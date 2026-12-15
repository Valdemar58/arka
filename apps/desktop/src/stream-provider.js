// The local renderer owns RTC only. Files and device credentials stay in main.
const peers = new Map();
let ticking = false;
async function gather(pc) {
  if (pc.iceGatheringState === "complete") return;
  await new Promise(resolve => { const t = setTimeout(done, 2500); function done() { clearTimeout(t); pc.removeEventListener("icegatheringstatechange", change); resolve(); } function change() { if (pc.iceGatheringState === "complete") done(); } pc.addEventListener("icegatheringstatechange", change); });
}
// A separate ordered channel keeps subtitle packets out of the video range reader.
function subtitleChannel(pc, channel, lease) {
  let busy = false, revision;
  const send = async index => {
    busy = true;
    try {
      const result = await window.host.call("stream-subtitles", { lease, index });
      if (index == null) {
        channel.send(JSON.stringify({ tracks:result }));
        return;
      }
      const bytes = new TextEncoder().encode(result);
      channel.send(JSON.stringify({ index, bytes:bytes.length }));
      const deadline = Date.now() + 30000;
      for (let i=0; i<bytes.length; i+=16384) {
        while (channel.bufferedAmount > 128*1024) {
          if (channel.readyState !== "open" || Date.now() > deadline) throw Error();
          await new Promise(resolve => setTimeout(resolve,20));
        }
        channel.send(bytes.subarray(i,i+16384));
      }
    } catch {
      if (channel.readyState === "open") channel.send(JSON.stringify({error:true,index}));
    } finally { busy = false; }
  };
  let requested;
  const flush = () => {
    if (!busy && requested != null && channel.readyState === "open") {
      const index = requested; requested = undefined;
      void send(index).finally(flush);
    }
  };
  channel.onmessage = ({ data }) => {
    if (typeof data !== "string" || !/^\d{1,6}$/.test(data)) return;
    requested = Number(data);
    flush();
  };
  pc.publishSubtitles = value => {
    if (channel.readyState !== "open" || busy || value === revision) return;
    revision = value;
    void send(null).finally(flush);
  };
}
async function peer(s) {
  const pc = new RTCPeerConnection({ iceServers: s.iceServers }); pc.generation = s.generation; pc.offer = s.offer; peers.set(s.id, pc);
  pc.ondatachannel = ({ channel: dc }) => {
    if (dc.label === "arka-subtitles-v1") {
      if (!pc.publishSubtitles) subtitleChannel(pc, dc, s.id);
      else dc.close();
      return;
    }
    // Older players interpret any unexpected string as a failed video read.
    if (dc.protocol === "arka-segments-v1") {
      let previous;
      pc.sendSegments = segments => {
        if (dc.readyState !== "open") return;
        const message = JSON.stringify({ segments });
        if (message === previous) return;
        dc.send(message);
        previous = message;
      };
    }
    let busy = false;
    dc.onmessage = async ({ data }) => {
      if (busy || typeof data !== "string" || data.length > 200) return;
      busy = true;
      let request;
      try {
        request = JSON.parse(data);
        if (!Number.isSafeInteger(request.id) || request.id < 0 || request.id > 0xffffffff) throw new Error("Bad request");
        const mark = (stage, ms) => {
          if (request.trace === 1 && dc.readyState === "open") dc.send(JSON.stringify({ trace: 1, id: request.id, stage, ms }));
        };
        const beforeRead = performance.now();
        mark("accepted");
        const bytes = new Uint8Array(await window.host.call("stream-read", { lease: s.id, offset: request.offset, length: request.length }));
        const beforeSend = performance.now();
        mark("read", Math.round(beforeSend - beforeRead));
        for (let offset = 0; offset < bytes.length; offset += 16384) {
          const until = Date.now() + 10000;
          while (dc.bufferedAmount > 512 * 1024 && dc.readyState === "open") { if (Date.now() > until) throw new Error("Backpressure timeout"); await new Promise(r => setTimeout(r, 10)); }
          if (dc.readyState !== "open") throw new Error("Closed");
          const part = bytes.subarray(offset, offset + 16384), packet = new Uint8Array(part.length + 8);
          const view = new DataView(packet.buffer); view.setUint32(0, request.id); view.setUint32(4, offset); packet.set(part, 8); dc.send(packet);
        }
        mark("sent", Math.round(performance.now() - beforeSend));
      } catch { if (dc.readyState === "open") dc.send(JSON.stringify({ error: true, id: request?.id })); }
      finally { busy = false; }
    };
  };
  try { await pc.setRemoteDescription({ type: "offer", sdp: s.offer }); await pc.setLocalDescription(await pc.createAnswer()); await gather(pc); await window.host.call("stream-answer", { lease: s.id, generation: s.generation, negotiation: s.negotiation, answer: pc.localDescription.sdp }); }
  catch { pc.close(); if (peers.get(s.id) === pc) peers.delete(s.id); }
}
setInterval(async () => {
  if (ticking) return; ticking = true;
  try {
    const streams = await window.host.call("streams");
    for (const [id, pc] of peers) if (!streams.some(s => s.id === id && s.generation === pc.generation && s.offer === pc.offer)) { pc.close(); peers.delete(id); }
    for (const s of streams) {
      if (s.offer && !peers.has(s.id)) void peer(s);
      peers.get(s.id)?.sendSegments?.(s.segments);
      peers.get(s.id)?.publishSubtitles?.(s.subtitleRevision ?? 0);
    }
  } finally { ticking = false; }
}, 500);
