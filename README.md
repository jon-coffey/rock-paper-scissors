# Rock · Paper · Scissors — Vision

Play Rock, Paper, Scissors against the computer using your hand gestures captured by your webcam. Powered by MediaPipe Tasks Vision (Hand Landmarker).

## Features
- Live webcam preview with canvas overlay of detected hand landmarks
- Real-time gesture recognition: ✊ Rock, ✋ Paper, ✌️ Scissors
- 3-second countdown after pressing "Play"
- Computer chooses randomly, winner is declared automatically
- Scoreboard and separate game log with gesture emojis

## Requirements
- A modern browser that supports ES Modules and `getUserMedia` (Chrome, Edge, Safari, Firefox)
- HTTPS or `http://localhost` is required to access the webcam

## Quick Start
1. Install and run a simple static web server from the project directory.
   - Python 3 (preinstalled on macOS):
     ```bash
     python3 -m http.server 5173
     ```
   - Or with Node.js:
     ```bash
     npx http-server -p 5173
     ```
2. Open the app in your browser:
   - http://localhost:5173
3. Grant camera permission when prompted.
4. Click "Play" and show one of the gestures inside the frame within 3 seconds.

## Project Structure
- `index.html` — App layout and UI containers
- `styles.css` — Styling and layout (responsive)
- `app.js` — Webcam handling, MediaPipe Hands detection, gesture classification, and game logic

## Gesture Tips
- Ensure good lighting; avoid strong backlight.
- Keep one hand in the frame; the app tracks one hand at a time.
- Keep the gesture steady during the countdown.
- Gestures supported:
  - ✊ Rock: closed fist
  - ✋ Paper: open palm
  - ✌️ Scissors: index and middle fingers extended; ring and pinky closed

## Troubleshooting
- "Error: Unable to access camera":
  - Ensure you are serving the site via `http://localhost` or HTTPS.
  - Check that your browser has camera permission for this page.
- Landmarks not visible or laggy:
  - Close other apps using the camera, reduce other heavy tabs.
  - Ensure sufficient lighting and keep your hand 30–70cm from the camera.
- Gesture misclassification:
  - Keep the hand more frontal to the camera.
  - Hold the gesture steady for ~0.5s to allow smoothing.

## Privacy
All processing happens in your browser; video frames do not leave your device. The model is loaded from a public CDN and Google Cloud Storage.
