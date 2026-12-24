# Exam Proctoring Assistant (video)

## Description

A web application that analyses the recording of an exam and lists the timestamped passages a human proctor should review: candidate out of frame, several faces, face very close to the camera, head turned. It never concludes that someone cheated.

## How it works

1. The video is sampled at 5 frames per second, using each frame's own timestamp.
2. The YuNet detector (ONNX, on CPU) returns the faces and five landmarks for each frame.
3. Simple rules turn faces and landmarks into per-frame signals, which are merged into timestamped segments.
4. The React interface is a report to fill in: video, ruler in seconds, and for each passage a decision (nothing to report, or to review) and a note. It prints on one page.

The same analysis exists twice: in the browser (ONNX Runtime Web, WebCodecs), where the video never leaves the device, and in a FastAPI backend (OpenCV), which deletes the video when the analysis ends. There is no face recognition.

## Status

The [online demo](https://detection-triche.vercel.app) analyses a local video or a webcam recording in the browser. It opens on an AI-generated scene (the people in it do not exist).

The head-turned rule was calibrated and tested on the Pointing'04 head pose photos (laboratory images). It has not been evaluated on real exam footage. Results, limits and ethics are in the [README](README.md).

## Tech stack

`Python` · `FastAPI` · `OpenCV` (YuNet, ONNX) · `NumPy` · `React` · `Vite` · `ONNX Runtime Web` · `WebCodecs`
