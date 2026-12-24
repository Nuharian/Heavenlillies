/**
 * Webcam → MediaPipe hand landmarks.
 *
 * The model and the wasm runtime are served from this project's vendor folder,
 * so the game runs with the network unplugged once it has been set up.
 *
 * Detection is driven by the camera's own frames (about 30 a second) rather
 * than by the render loop, so the meadow can draw at 60 while the hands are
 * read at 30 — and the gesture engine sees one update per camera frame, which
 * is what its "a pose must hold for three frames" rule expects.
 */

import { FilesetResolver, HandLandmarker } from 'tasks-vision';

const MODEL = './vendor/mediapipe/hand_landmarker.task';
const WASM = './vendor/mediapipe/wasm';

export class HandTracker {
  constructor(landmarker, video) {
    this.landmarker = landmarker;
    this.video = video;
    this.hands = [];
    this.frame = 0;
    this._lastRead = -1;
    this._lastMs = -1;
    this._running = false;
    this._pending = null;
  }

  /**
   * `delegate` is CPU on purpose. The GPU delegate is faster on a good card,
   * but on low-end laptops it fights the game for the same GPU and fails
   * outright on some older integrated chips. On the CPU the model runs on a
   * worker-side wasm build, which leaves the graphics card to the meadow.
   */
  static async create(video, { maxHands = 2, delegate = 'CPU' } = {}) {
    const fileset = await FilesetResolver.forVisionTasks(WASM);
    const landmarker = await HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: 'VIDEO',
      numHands: maxHands,
      minHandDetectionConfidence: 0.6,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    return new HandTracker(landmarker, video);
  }

  /** Ask for the camera and start reading frames. */
  async start() {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: 'user' },
      audio: false,
    });
    this.stream = stream;
    this.video.srcObject = stream;
    await this.video.play();
    this._running = true;
    this._schedule();
  }

  stop() {
    this._running = false;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.landmarker?.close();
  }

  _schedule() {
    if (!this._running) return;
    if (this.video.requestVideoFrameCallback) {
      this.video.requestVideoFrameCallback(() => {
        this._detect();
        this._schedule();
      });
    } else {
      // Older browsers: fall back to a plain 30 Hz timer.
      this._pending = setTimeout(() => {
        this._detect();
        this._schedule();
      }, 33);
    }
  }

  _detect() {
    const video = this.video;
    if (!video.videoWidth) return;

    // Timestamps have to strictly increase or MediaPipe refuses the frame.
    const ms = Math.max(performance.now() | 0, this._lastMs + 1);
    this._lastMs = ms;

    let result;
    try {
      result = this.landmarker.detectForVideo(video, ms);
    } catch {
      return; // a dropped frame is not worth a crash
    }

    const aspect = video.videoWidth / video.videoHeight;
    const hands = [];
    const landmarks = result.landmarks || [];
    const world = result.worldLandmarks || [];

    for (let i = 0; i < landmarks.length; i++) {
      hands.push({
        // Mirrored, so moving your hand right moves the mark right.
        image: landmarks[i].map((p) => [1 - p.x, p.y, p.z]),
        world: (world[i] || landmarks[i]).map((p) => [-p.x, p.y, p.z]),
        aspect,
        handedness: result.handedness?.[i]?.[0]?.categoryName || '',
      });
    }

    this.hands = hands;
    this.frame++;
  }

  /**
   * The newest reading, once. Returns null when nothing new has arrived, so
   * the gesture engine is only stepped on real camera frames.
   */
  consume() {
    if (this.frame === this._lastRead) return null;
    this._lastRead = this.frame;
    return this.hands;
  }
}
