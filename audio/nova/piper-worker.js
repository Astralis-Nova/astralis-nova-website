let ort, createPiperPhonemize;
const model = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/l2arctic/medium/en_US-l2arctic-medium.onnx';
const phonemizerBase = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
let ready;
async function loadVoice() {
  // A classic worker permits the runtime's WASM bootstrap to use importScripts.
  importScripts('https://cdnjs.cloudflare.com/ajax/libs/onnxruntime-web/1.18.0/ort.min.js');
  ort = self.ort;
  if (!ort) throw Error('ONNX runtime unavailable');
  ({createPiperPhonemize} = await import('https://cdn.jsdelivr.net/gh/diffusionstudio/vits-web@f9ad810fa202420337a91b2f683bf1ccb223b5ae/src/piper.js'));
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = 'https://cdnjs.cloudflare.com/ajax/libs/onnxruntime-web/1.18.0/';
  const response = await fetch(model + '.json');
  if (!response.ok) throw Error('Piper configuration unavailable');
  const config = await response.json();
  const speaker = config.speaker_id_map.LXC;
  if (speaker !== 12) throw Error('LXC speaker mapping mismatch');
  const weights = await fetch(model);
  if (!weights.ok) throw Error('LXC model download failed: '+weights.status);
  const session = await ort.InferenceSession.create(await weights.arrayBuffer(), {executionProviders:['wasm']});
  return {config, speaker, session};
}

function wav(samples, rate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const header = new DataView(buffer);
  const tag = (offset, value) => new Uint8Array(buffer, offset, 4).set(new TextEncoder().encode(value));
  tag(0,'RIFF'); header.setUint32(4,buffer.byteLength-8,true);
  tag(8,'WAVE'); tag(12,'fmt '); header.setUint32(16,16,true);
  header.setUint16(20,1,true); header.setUint16(22,1,true);
  header.setUint32(24,rate,true); header.setUint32(28,rate*2,true);
  header.setUint16(32,2,true); header.setUint16(34,16,true);
  tag(36,'data'); header.setUint32(40,samples.length*2,true);
  for (let i=0;i<samples.length;i++) header.setInt16(44+i*2,Math.max(-1,Math.min(1,samples[i]))*32767,true);
  return new Blob([buffer],{type:'audio/wav'});
}

let queue=Promise.resolve();
self.onmessage = ({data}) => {queue=queue.then(()=>render(data));};
async function render(data) {
  try {
    const {config, speaker, session} = await (ready ||= loadVoice());
    if(data.preload){self.postMessage({id:data.id,speaker:'LXC',ready:true});return;}
    const utterances = [];
    const phonemizer = await createPiperPhonemize({
      locateFile: name => name.endsWith('.wasm') ? phonemizerBase+'.wasm' : name.endsWith('.data') ? phonemizerBase+'.data' : name,
      print: line => utterances.push(JSON.parse(line).phoneme_ids)
    });
    phonemizer.callMain(['-l',config.espeak.voice,'--input',JSON.stringify([{text:data.text}]),'--espeak_data','/espeak-ng-data']);
    const parts = [];
    const {noise_scale,length_scale,noise_w} = config.inference;
    const integers = values => new ort.Tensor('int64', BigInt64Array.from(values, BigInt), [values.length]);
    for (const ids of utterances) {
      const output = await session.run({
        input:new ort.Tensor('int64',BigInt64Array.from(ids,BigInt),[1,ids.length]),
        input_lengths:integers([ids.length]), sid:integers([speaker]),
        scales:new ort.Tensor('float32',Float32Array.of(noise_scale,(length_scale ?? 1) * 1.40,noise_w),[3])
      });
      parts.push(output.output.data);
    }
    if (!parts.length) throw Error('Empty Piper response');
    const samples = new Float32Array(parts.reduce((total,part)=>total+part.length,0));
    let offset=0;
    for (const part of parts) { samples.set(part,offset); offset+=part.length; }
    self.postMessage({id:data.id,speaker:'LXC',audio:wav(samples,config.audio.sample_rate)});
  } catch (error) {
    ready = null;
    console.warn('Nova LXC synthesis failed',error);
    self.postMessage({id:data.id,error:String(error?.message||error)});
  }
};