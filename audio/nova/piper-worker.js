// Use English phonemes with the Vietnamese Piper speaker for Nova's English lines.
import { predict, HF_BASE, PATH_MAP } from 'https://cdn.jsdelivr.net/npm/@diffusionstudio/vits-web@1.0.3/dist/vits-web.js';
const voiceId = 'vi_VN-vais1000-medium';
let setup;
async function prepare() {
  const url = HF_BASE + '/' + PATH_MAP[voiceId] + '.json';
  const directory = await (await navigator.storage.getDirectory()).getDirectoryHandle('piper', {create:true});
  const file = await directory.getFileHandle(url.split('/').pop(), {create:true});
  const cached = await file.getFile();
  if (cached.size && JSON.parse(await cached.text()).espeak.voice === 'en-us') return;
  const response = await fetch(url);
  if (!response.ok) throw Error('Piper configuration unavailable');
  const config = await response.json();
  config.espeak.voice = 'en-us';
  const output = await file.createWritable();
  await output.write(JSON.stringify(config));
  await output.close();
}
self.onmessage = async ({data}) => {
  try {
    await (setup ||= prepare());
    const audio = await predict({text:data.text, voiceId});
    self.postMessage({id:data.id, audio});
  } catch {
    setup = null;
    self.postMessage({id:data.id});
  }
};