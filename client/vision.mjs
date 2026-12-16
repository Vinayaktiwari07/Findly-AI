// MobileNet-0.25 weights, global average pooled before the ImageNet prediction layer.
import * as tf from '@tensorflow/tfjs';
let ready;
export function loadEncoder(def, bytes) {
  if (!ready)
    ready = (async () => {
      await tf.setBackend('cpu');
      await tf.ready();
      const model = await tf.loadLayersModel(
        tf.io.fromMemory({
          modelTopology: def.modelTopology,
          weightSpecs: def.weightsManifest[0].weights,
          weightData: bytes,
        }),
      );
      const encoder = tf.model({
        inputs: model.inputs,
        outputs: model.getLayer('global_average_pooling2d_1').output,
      });
      return (image) =>
        tf.tidy(() => {
          let x = image.data
            ? tf.tensor3d(image.data, [image.height, image.width, 4], 'int32').slice([0, 0, 0], [-1, -1, 3])
            : tf.browser.fromPixels(image);
          let y = encoder
            .predict(
              tf.image.resizeBilinear(x, [224, 224], true).toFloat().sub(127.5).div(127.5).expandDims(0),
            )
            .flatten();
          return Array.from(y.div(y.norm().add(1e-8)).dataSync(), (v) => Number(v.toFixed(6)));
        });
    })();
  return ready;
}
