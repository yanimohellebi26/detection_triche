# Exam Proctoring Assistant (video)

## Tagline
Lists the passages of an exam video that a human proctor should review.

## Description
A FastAPI and React application that analyses a recorded exam video and returns timestamped passages: candidate out of frame, several faces, face very close to the camera, head turned. Faces are found with OpenCV's YuNet detector, then simple per-frame rules are merged into segments. The proctor watches each passage and decides; the tool gives no verdict.

## Motivation
Reviewing hours of exam footage is tedious. The tool points to the moments worth a look, and leaves the judgement to a person.

## Tech Stack
- **Backend**: Python, FastAPI, OpenCV (YuNet, ONNX, on CPU), NumPy
- **Frontend**: React, Vite
- **Tests and CI**: pytest, Vitest, Ruff, GitHub Actions
- **Demo hosting**: Vercel (static site)

## Key Features
- Video upload and analysis at 5 frames per second, including variable frame rate files
- Per-frame rules on faces and landmarks, merged into timestamped segments
- Timeline and clickable list of passages in the video player
- Online demo that replays the report produced for a synthetic video, without a server
- Reproducible checks: a synthetic video with a known scenario, and an evaluation on the Pointing'04 head pose photos

## Limits
- Images only: no sound, screen, phone or object analysis
- Head rotation is a rough indicator, weak below 45 degrees; gaze and lowered heads are not detected
- Never evaluated on real exam footage

## Category
`Computer Vision` · `Full-Stack` · `EdTech`

## Links
- Demo: https://detection-triche.vercel.app
- GitHub: https://github.com/yanimohellebi26/detection_triche
