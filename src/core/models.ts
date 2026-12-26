// Small models that run on the device itself, so that no picture and no voice has to travel
// for them. They are fetched once, through Delta's own server, checked, then kept.

export interface Model {
  url: string;
  bytes: number;
  sha256: string;
}

export const MODELS = {
  /** The hand and its signs. Google MediaPipe, Apache 2.0. */
  gestes: {
    url: "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task",
    bytes: 8373440,
    sha256: "97952348cf6a6a4915c2ea1496b4b37ebabc50cbbf80571435643c455f2b0482",
  },
  /** Everyday objects. EfficientDet-Lite0, Apache 2.0. */
  objets: {
    url: "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite",
    bytes: 4602795,
    sha256: "0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb",
  },
  /** What makes a voice different from another. WeSpeaker ResNet34, trained on VoxCeleb, CC BY 4.0. */
  voix: {
    url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/wespeaker_en_voxceleb_resnet34_LM.onnx",
    bytes: 26530589,
    sha256: "ce2c5db3fb2c438f1d58de35577c951bc27ea0d41ef74968de4a480a1a59e39b",
  },
} as const satisfies Record<string, Model>;

export type ModelName = keyof typeof MODELS;

/** One answer of the server cannot weigh more than 4.5 MB. */
export const PART = 4_000_000;
export const partsOf = (m: Model) => Math.ceil(m.bytes / PART);
/** Where the device keeps them. The service worker knows this name too. */
export const MODEL_STORE = "delta-modeles";
