# Exam Proctoring Assistant (video)

## Description

A web application that analyses the recording of an exam and lists the timestamped passages a human proctor should review: candidate out of frame, several faces, face very close to the camera, head turned. It never concludes that someone cheated.

## How it works

1. The FastAPI backend samples the uploaded video at 5 frames per second, using each frame's own timestamp.
2. OpenCV's YuNet detector (ONNX, on CPU) returns the faces and five landmarks for each frame.
3. Simple rules turn faces and landmarks into per-frame signals, which are merged into timestamped segments.
4. The React frontend shows the video, a timeline and the list of passages; a click jumps to the passage.

The video is deleted from the server when the analysis ends. There is no face recognition.

## Status

Working locally. The [online demo](https://detection-triche.vercel.app) replays, in the browser, the report the backend produced for a synthetic video; it does not accept uploads.

The head-turned rule was calibrated and tested on the Pointing'04 head pose photos (laboratory images). It has not been evaluated on real exam footage. Results, limits and ethics are in the [README](README.md).

## Tech stack

`Python` · `FastAPI` · `OpenCV` (YuNet, ONNX) · `NumPy` · `React` · `Vite`
