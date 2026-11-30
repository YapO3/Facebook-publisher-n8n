const path = require("path");

const PROFILE_DIR =
    process.env.FACEBOOK_PROFILE ||
    path.join(__dirname, "../fb-profile");

const UPLOADS_DIR = path.join(__dirname, "../uploads");
const IMAGES_DIR = path.join(__dirname, "../images");

const PORT = process.env.PORT || 3000;

module.exports = {
    PROFILE_DIR,
    UPLOADS_DIR,
    IMAGES_DIR,
    PORT,

};