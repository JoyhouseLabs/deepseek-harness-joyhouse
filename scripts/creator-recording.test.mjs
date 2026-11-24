import test from 'node:test'
import assert from 'node:assert/strict'
import {NarrationCapture,base64Audio}from'../packages/joyhouse-dsh-creator/src/client/recording.ts'
function globals(t,values){for(const [key,value]of Object.entries(values)){const old=Object.getOwnPropertyDescriptor(globalThis,key);Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key]})}}
function stream(){const track=new EventTarget();track.stops=0;track.stop=()=>{track.stops++};return{getTracks:()=>[track],track}}
class Recorder{static isTypeSupported(m){return m.startsWith('audio/webm')}constructor(s,opts){this.stream=s;this.mimeType=opts.mimeType;this.state='inactive';this.opts=opts;}start(){this.state='recording';}stop(){this.state='inactive';queueMicrotask(()=>{this.ondataavailable?.({data:new Blob(['audio samples'])});this.onstop?.();})}}
test('recording captures only after a user start, preserves full-rate blobs, and releases tracks on stop',async t=>{
 const s=stream();let requests=0,options;
 globals(t,{MediaRecorder:Recorder,navigator:{mediaDevices:{getUserMedia:async o=>{requests++;options=o;return s}}}})
 const c=new NarrationCapture();assert.equal(requests,0);await c.start('usb-input',()=>assert.fail('Unexpected recording error'));
 assert.deepEqual(options.audio.deviceId,{exact:'usb-input'});assert.equal(options.video,false);const blob=await c.stop();assert.equal(blob.type,'audio/webm;codecs=opus');assert.equal(await blob.text(),'audio samples');assert.ok(s.track.stops>0);c.dispose();assert.equal(requests,1)
 assert.equal(base64Audio(new Uint8Array([0,1,255])),Buffer.from([0,1,255]).toString('base64'))
})
test('cancelling a pending microphone permission releases a late grant without recording',async t=>{
 let grant;const s=stream();globals(t,{MediaRecorder:Recorder,navigator:{mediaDevices:{getUserMedia:()=>new Promise(r=>grant=r)}}});const c=new NarrationCapture(),started=c.start('',()=>{});c.dispose();grant(s);await assert.rejects(started,/CANCELLED/);assert.equal(s.track.stops,1)
})
test('permission denial and device interruptions are actionable and release capture',async t=>{
 globals(t,{MediaRecorder:Recorder,navigator:{mediaDevices:{getUserMedia:async()=>{throw new DOMException('Denied','NotAllowedError')}}}});await assert.rejects(new NarrationCapture().start('',()=>{}),/MICROPHONE_DENIED/)
 const s=stream();navigator.mediaDevices.getUserMedia=async()=>s;const errors=[],c=new NarrationCapture();await c.start('',code=>errors.push(code));s.track.dispatchEvent(new Event('ended'));assert.deepEqual(errors,['RECORDING_FAILED']);assert.ok(s.track.stops>0)
})
