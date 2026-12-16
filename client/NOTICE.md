# Assets and software

The synthetic item scenes and illustrated campus backdrop were created for Findly. The site uses only fictional reports. DM Sans is distributed with its OFL license in static/DM-Sans-LICENSE.txt.

The demo uses TensorFlow.js MobileNet V1 0.25 at 224 px. The model JSON and weights come from https://storage.googleapis.com/tfjs-models/tfjs/mobilenet_v1_0.25_224/model.json and its original shards. The shards were concatenated in manifest order and the manifest paths updated. The classifier head is omitted during inference. See https://github.com/tensorflow/tfjs-models/tree/master/mobilenet and the Apache 2.0 license in static/Apache-2.0.txt.

The full server downloads openai/clip-vit-base-patch32 via Transformers. See https://huggingface.co/openai/clip-vit-base-patch32 and https://github.com/openai/CLIP. The demo includes a small derived vocabulary, created by the evaluation script. Check model terms and dataset rights before deployment. Library notices and dependency licenses are included in static. The original projects retain their respective licenses.
