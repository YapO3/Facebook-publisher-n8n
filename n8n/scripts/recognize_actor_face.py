#!/usr/bin/env python3
"""Recognize the main face in a local video against CaptionActorFace examples."""

import argparse
import json
import os
from pathlib import Path


def emit(payload):
    print(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))


def load_env(path):
    values = {}
    try:
        for raw_line in Path(path).read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip().strip('"').strip("'")
    except OSError:
        pass
    return values


def env_value(values, key, default=""):
    return os.environ.get(key, values.get(key, default))


def inside_uploads(project_root, relative_path):
    raw = str(relative_path or "").replace("\\", "/").lstrip("/")
    if not raw.startswith("actor-faces/") or ".." in raw.split("/"):
        return None
    uploads = (Path(project_root) / "uploads").resolve()
    candidate = (uploads / raw).resolve()
    try:
        candidate.relative_to(uploads / "actor-faces")
    except ValueError:
        return None
    return candidate


def unknown(reason, **extra):
    return {"status": "unknown", "actorId": None, "actorName": "", "actorWhatsApp": "", "confidence": 0, "reason": reason, **extra}


def cleanup_video(path):
    try:
        if path.is_file():
            path.unlink()
    except OSError:
        pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--video", required=True)
    parser.add_argument("--project-root", required=True)
    parser.add_argument("--env-file", default="")
    parser.add_argument("--model-dir", required=True)
    parser.add_argument("--max-frames", type=int, default=12)
    parser.add_argument("--threshold", type=float, default=0.363)
    args = parser.parse_args()
    video_path = Path(args.video).resolve()

    try:
        import cv2
        import mysql.connector
    except Exception as error:
        cleanup_video(video_path)
        emit({"status": "error", "actorId": None, "actorName": "", "actorWhatsApp": "", "confidence": 0, "reason": "Face recognition dependencies are unavailable: " + str(error)[:200]})
        return 0

    values = load_env(args.env_file or Path(args.project_root) / ".env")
    project_root = Path(args.project_root).resolve()
    model_dir = Path(args.model_dir).resolve()
    detector_model = model_dir / "face_detection_yunet_2023mar.onnx"
    recognizer_model = model_dir / "face_recognition_sface_2021dec.onnx"
    if not video_path.is_file():
        emit(unknown("Video file is missing"))
        return 0
    if not detector_model.is_file() or not recognizer_model.is_file():
        cleanup_video(video_path)
        emit({"status": "error", "actorId": None, "actorName": "", "actorWhatsApp": "", "confidence": 0, "reason": "YuNet or SFace model file is missing"})
        return 0

    db = None
    try:
        db = mysql.connector.connect(
            host=env_value(values, "MYSQL_HOST", "127.0.0.1"),
            port=int(env_value(values, "MYSQL_PORT", "3306")),
            user=env_value(values, "MYSQL_USER", "root"),
            password=env_value(values, "MYSQL_PASSWORD", ""),
            database=env_value(values, "MYSQL_DATABASE", "fb_publisher_n8n_2"),
        )
        cursor = db.cursor(dictionary=True)
        cursor.execute("SELECT a.id, a.name, a.whatsapp_url AS whatsappUrl, f.image_path AS imagePath FROM CaptionActorFace f JOIN CaptionActor a ON a.id=f.actor_id ORDER BY a.id, f.id")
        rows = cursor.fetchall()
        cursor.close()
        if not rows:
            emit(unknown("No Actor face examples configured"))
            return 0

        detector = cv2.FaceDetectorYN.create(str(detector_model), "", (320, 320), 0.6, 0.3, 5000)
        recognizer = cv2.FaceRecognizerSF.create(str(recognizer_model), "")

        references = {}
        actor_info = {}
        for row in rows:
            image_path = inside_uploads(project_root, row["imagePath"])
            if not image_path or not image_path.is_file():
                continue
            image = cv2.imread(str(image_path))
            if image is None:
                continue
            detector.setInputSize((image.shape[1], image.shape[0]))
            _, faces = detector.detect(image)
            if faces is None or len(faces) == 0:
                continue
            face = max(faces, key=lambda item: float(item[2]) * float(item[3]))
            aligned = recognizer.alignCrop(image, face)
            feature = recognizer.feature(aligned)
            actor_id = int(row["id"])
            references.setdefault(actor_id, []).append(feature)
            actor_info[actor_id] = {"actorName": str(row["name"]), "actorWhatsApp": str(row["whatsappUrl"])}

        if not references:
            emit(unknown("No usable Actor face examples found"))
            return 0

        capture = cv2.VideoCapture(str(video_path))
        total_frames = int(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        fps = float(capture.get(cv2.CAP_PROP_FPS) or 0)
        if total_frames <= 0:
            capture.release()
            emit(unknown("Video contains no readable frames"))
            return 0
        sample_count = max(1, min(int(args.max_frames), total_frames))
        frame_indexes = sorted({int(round(index)) for index in [i * (total_frames - 1) / max(1, sample_count - 1) for i in range(sample_count)]})
        observations = []
        for frame_index in frame_indexes:
            capture.set(cv2.CAP_PROP_POS_FRAMES, frame_index)
            ok, frame = capture.read()
            if not ok or frame is None:
                continue
            detector.setInputSize((frame.shape[1], frame.shape[0]))
            _, faces = detector.detect(frame)
            if faces is None or len(faces) == 0:
                continue
            face = max(faces, key=lambda item: float(item[2]) * float(item[3]))
            aligned = recognizer.alignCrop(frame, face)
            feature = recognizer.feature(aligned)
            best_actor = None
            best_score = -1.0
            for actor_id, actor_features in references.items():
                actor_score = max(float(recognizer.match(feature, reference, cv2.FaceRecognizerSF_FR_COSINE)) for reference in actor_features)
                if actor_score > best_score:
                    best_actor = actor_id
                    best_score = actor_score
            observations.append((best_actor, best_score))
        capture.release()

        usable = len(observations)
        if usable < 2:
            emit(unknown("Fewer than two usable face frames", framesAnalyzed=usable))
            return 0
        per_actor = {}
        for actor_id, score in observations:
            if score >= float(args.threshold):
                per_actor.setdefault(actor_id, []).append(score)
        if not per_actor:
            emit(unknown("No reliable Actor match", framesAnalyzed=usable))
            return 0
        ranked = sorted(per_actor.items(), key=lambda item: (len(item[1]), sum(item[1]) / len(item[1])), reverse=True)
        winner_id, winner_scores = ranked[0]
        if len(ranked) > 1:
            second_id, second_scores = ranked[1]
            if len(winner_scores) == len(second_scores) and abs(sum(winner_scores) / len(winner_scores) - sum(second_scores) / len(second_scores)) < 0.03:
                emit(unknown("Multiple Actors have similar face scores", framesAnalyzed=usable))
                return 0
        if len(winner_scores) < 2 or len(winner_scores) / usable < 0.6:
            emit(unknown("Actor match did not reach the frame-consistency threshold", framesAnalyzed=usable, matchedFrames=len(winner_scores)))
            return 0
        info = actor_info[winner_id]
        emit({"status": "matched", "actorId": winner_id, **info, "confidence": round(sum(winner_scores) / len(winner_scores), 4), "framesAnalyzed": usable, "matchedFrames": len(winner_scores)})
        return 0
    except Exception as error:
        emit({"status": "error", "actorId": None, "actorName": "", "actorWhatsApp": "", "confidence": 0, "reason": "Face recognition failed: " + str(error)[:200]})
        return 0
    finally:
        cleanup_video(video_path)
        if db is not None:
            try:
                db.close()
            except Exception:
                pass


if __name__ == "__main__":
    raise SystemExit(main())
