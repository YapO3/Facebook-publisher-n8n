from collections import defaultdict


# [RULE: ai-caption.face-recognition]
def select_actor_candidate(observations, threshold):
    """Select one unique Actor candidate from per-frame best-match scores."""
    observations = list(observations)
    frames_analyzed = len(observations)
    scores_by_actor = defaultdict(list)

    for actor_id, score in observations:
        if actor_id is not None and float(score) >= float(threshold):
            scores_by_actor[actor_id].append(float(score))

    if not scores_by_actor:
        return {
            "status": "unknown",
            "actorId": None,
            "confidence": 0,
            "reason": "No reliable Actor match",
            "framesAnalyzed": frames_analyzed,
        }

    if len(scores_by_actor) > 1:
        return {
            "status": "unknown",
            "actorId": None,
            "confidence": 0,
            "reason": "Multiple Actor candidates matched the similarity threshold",
            "framesAnalyzed": frames_analyzed,
        }

    actor_id, matched_scores = next(iter(scores_by_actor.items()))
    return {
        "status": "matched",
        "actorId": actor_id,
        "confidence": round(sum(matched_scores) / len(matched_scores), 4),
        "framesAnalyzed": frames_analyzed,
        "matchedFrames": len(matched_scores),
    }
