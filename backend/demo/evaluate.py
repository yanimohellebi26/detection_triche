"""Contrôle chiffré du pipeline sur la vidéo synthétique (vérité terrain connue).

Usage (depuis ``backend/``) : ``python -m demo.evaluate [--json rapport.json]``

Ce n'est pas une mesure de performance en conditions réelles : la vidéo est
dessinée et a été réglée pour que le détecteur reconnaisse le visage. Le
contrôle vérifie que la chaîne complète (lecture, détection, règles,
segmentation) produit les bons segments aux bons instants.
"""

from __future__ import annotations

import argparse
import json
import tempfile
from pathlib import Path

from demo.synthetic_video import EXPECTED_EVENT, situation_at, write_video
from services.face_detector import YuNetFaceDetector
from services.video_analysis import EVENT_LABELS, Settings, analyze_video, iter_frames


def _overlap(a: dict, b: dict) -> float:
    inter = max(0.0, min(a["end_s"], b["end_s"]) - max(a["start_s"], b["start_s"]))
    union = max(a["end_s"], b["end_s"]) - min(a["start_s"], b["start_s"])
    return inter / union if union else 0.0


def evaluate(video_path: Path, truth: list[dict], settings: Settings | None = None) -> dict:
    settings = settings or Settings()
    detector = YuNetFaceDetector()

    # Niveau image : chaque image analysée est comparée à la situation scénarisée.
    counts = {event: {"tp": 0, "fp": 0, "fn": 0} for event in EVENT_LABELS}
    for result, _frame in iter_frames(video_path, detector, settings):
        expected = EXPECTED_EVENT[situation_at(result.time_s)]
        for event in EVENT_LABELS:
            predicted, actual = event in result.events, event == expected
            if predicted and actual:
                counts[event]["tp"] += 1
            elif predicted:
                counts[event]["fp"] += 1
            elif actual:
                counts[event]["fn"] += 1
    per_frame = {}
    for event, c in counts.items():
        precision = c["tp"] / (c["tp"] + c["fp"]) if c["tp"] + c["fp"] else None
        recall = c["tp"] / (c["tp"] + c["fn"]) if c["tp"] + c["fn"] else None
        per_frame[event] = {**c, "precision": precision, "recall": recall}

    # Niveau segment : un segment attendu est retrouvé si un segment du même type
    # le recouvre avec un IoU temporel ≥ 0,5.
    report = analyze_video(video_path, detector, settings)
    predicted = report["events"]
    matched = [
        any(p["type"] == t["type"] and _overlap(p, t) >= 0.5 for p in predicted) for t in truth
    ]
    false_alarms = [
        p
        for p in predicted
        if not any(p["type"] == t["type"] and _overlap(p, t) > 0 for t in truth)
    ]
    return {
        "video_duration_s": report["video"]["duration_s"],
        "analyzed_frames": report["analyzed_frames"],
        "segments_expected": len(truth),
        "segments_found": sum(matched),
        "false_alarm_segments": len(false_alarms),
        "per_frame": per_frame,
        "truth": truth,
        "predicted": predicted,
    }


def _fmt(value: float | None) -> str:
    return "—" if value is None else f"{value:.2f}"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--json", type=Path, help="écrire le rapport complet dans ce fichier")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        video = Path(tmp) / "exam_synthetic.mp4"
        result = evaluate(video, write_video(video))

    print(
        f"Vidéo synthétique : {result['video_duration_s']} s, "
        f"{result['analyzed_frames']} images analysées"
    )
    print(
        f"Segments retrouvés : {result['segments_found']}/{result['segments_expected']} "
        f"(IoU ≥ 0,5) — fausses alertes : {result['false_alarm_segments']}"
    )
    print("\n| Signal | Précision (image) | Rappel (image) |\n|---|---|---|")
    for event, m in result["per_frame"].items():
        print(f"| {EVENT_LABELS[event]} | {_fmt(m['precision'])} | {_fmt(m['recall'])} |")
    if args.json:
        args.json.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
