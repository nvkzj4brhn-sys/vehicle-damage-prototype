// A direct line between two browsers. They find each other with a short code over public meeting points, which only pass on the first, encrypted greeting, or by copying two long codes by hand without anybody in between.
import { joinRoom } from 'trystero';
import { bundle, unbundle } from './stream.ts';

const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', APP = 'crash-test-lab-duo-1', ICE: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const MEET = ['wss://nostr-pub.wellorder.net', 'wss://nostr.data.haus', 'wss://bucket.coracle.social', 'wss://no.str.cr', 'wss://relay.angor.io', 'wss://nostr.sathoarder.com'];
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map(n => LETTERS[n % 32]).join('');
/** The code in what somebody typed or pasted, also in a whole link. */
export const codeIn = (text: string) => { const t = (/#join=([^&\s]+)/.exec(text)?.[1] ?? text).toUpperCase().replace(/[^0-9A-Z]/g, ''); return t.length === 8 && [...t].every(c => LETTERS.includes(c)) ? t : undefined; };
export const spaced = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

export type Phase = 'looking' | 'connecting' | 'on' | 'lost';
export class Link {
  phase: Phase = 'looking'; readonly host: boolean; ping = 0; onphase: (p: Phase, why?: string) => void = () => {}; onquick: (b: ArrayBuffer) => void = () => {}; onsure: (o: any) => void = () => {};
  private pc?: RTCPeerConnection; private quick?: RTCDataChannel; private sure?: RTCDataChannel; private room?: ReturnType<typeof joinRoom>; private beat = 0; private heard = 0; private over = false; private mine = false; private timer = 0;
  constructor(host: boolean) { this.host = host; }
  /** Meets whoever has the same code. */
  meet(code: string) {
    const urls = (globalThis as { duoRelays?: string[] }).duoRelays ?? MEET; // the tests bring their own
    try {
      this.room = joinRoom({ appId: APP, password: code, relayConfig: { urls }, rtcConfig: { iceServers: ICE } }, `duo-${code}`);
      this.room.onPeerJoin(({ peerId }) => { const pc = this.room?.getPeers()[peerId]?.connection; if (pc && !this.pc && !this.over) this.attach(pc); });
    } catch { this.end('No meeting point could be reached from here. Use the two long codes instead.'); }
  }
  private attach(pc: RTCPeerConnection) {
    this.pc = pc; this.go('connecting');
    this.quick = pc.createDataChannel('quick', { negotiated: true, id: 500, ordered: false, maxRetransmits: 0 }); this.sure = pc.createDataChannel('sure', { negotiated: true, id: 501 }); this.quick.binaryType = this.sure.binaryType = 'arraybuffer';
    const open = () => { if (this.phase !== 'connecting' || this.quick!.readyState !== 'open' || this.sure!.readyState !== 'open') return; this.heard = performance.now(); this.beat = window.setInterval(() => this.pulse(), 1000); this.go('on'); };
    this.quick.onopen = this.sure.onopen = open; open(); this.sure.onclose = () => this.end('The other side has left.');
    this.quick.onmessage = e => { this.heard = performance.now(); if (e.data instanceof ArrayBuffer) this.onquick(e.data); };
    this.sure.onmessage = e => { this.heard = performance.now(); const o = e.data instanceof ArrayBuffer ? unbundle(e.data) : undefined; if (!o) return; if (o.type === 'ping') this.sendSure({ type: 'pong', t: o.t }); else if (o.type === 'pong') this.ping = performance.now() - Number(o.t) || 0; else if (o.type === 'bye') this.end('The other side has left.'); else this.onsure(o); };
    pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.end(this.phase === 'on' ? 'The connection has broken.' : 'The two computers could not reach each other. One of the networks may forbid it; the same Wi-Fi works best.'); });
    this.timer = window.setTimeout(() => { if (this.phase === 'connecting') this.end('No answer. Perhaps somebody else is already playing there, or one of the networks forbids direct connections.'); }, 30000);
  }
  private pulse() { this.sendSure({ type: 'ping', t: performance.now() }); if (performance.now() - this.heard > 15000) this.end('Nothing has been heard from the other side for 15 seconds.'); }
  get silent() { return this.phase === 'on' && performance.now() - this.heard > 2500; }
  private go(p: Phase, why?: string) { this.phase = p; this.onphase(p, why); }
  /** Pictures may be left out when the line is too slow for all of them. */
  sendQuick(b: ArrayBuffer) { if (this.quick?.readyState === 'open' && this.quick.bufferedAmount < 60000) try { this.quick.send(b); } catch { /* it has just been closed */ } }
  sendSure(o: object) { this.sendRaw(bundle(o)); }
  sendRaw(b: ArrayBuffer) { if (this.sure?.readyState === 'open') try { this.sure.send(b); } catch { /* it has just been closed */ } }
  end(why = '') { if (this.over) return; if (this.phase === 'on') this.sendSure({ type: 'bye' }); this.over = true; clearInterval(this.beat); clearTimeout(this.timer); const { pc, room } = this; setTimeout(() => { void room?.leave().catch(() => {}); if (this.mine) pc?.close(); }, 200); this.go('lost', why); }

  // ---- by hand: one side makes an invitation, the other one an answer to it
  private own() { this.mine = true; const pc = new RTCPeerConnection({ iceServers: ICE }); this.attach(pc); clearTimeout(this.timer); return pc; }
  async invite() { const pc = this.own(); await pc.setLocalDescription(await pc.createOffer()); return written(pc); }
  async answer(text: string) { const d = await read(text, 'offer'); if (!d) throw new Error('This is not an invitation. Copy all of it.'); const pc = this.own(); await pc.setRemoteDescription(d); await pc.setLocalDescription(await pc.createAnswer()); return written(pc); }
  async accept(text: string) { const d = await read(text, 'answer'); if (!d || !this.pc) throw new Error('This is not an answer. Copy all of it.'); await this.pc.setRemoteDescription(d); }
}
async function through(s: ReadableWritablePair<Uint8Array, BufferSource>, b: Uint8Array) { return new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(s)).arrayBuffer()); }
/** All ways to reach this computer, once they are known, as one long word. */
async function written(pc: RTCPeerConnection) {
  await new Promise<void>(r => { if (pc.iceGatheringState === 'complete') return r(); const t = setTimeout(r, 4000); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } }); });
  const d = pc.localDescription!, b = await through(new CompressionStream('deflate-raw') as never, new TextEncoder().encode(`${d.type}\n${d.sdp}`)); return `CTL1.${btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}
async function read(text: string, type: RTCSdpType): Promise<RTCSessionDescriptionInit | undefined> {
  try { const m = /CTL1\.([\w-]{50,20000})/.exec(text.replace(/\s/g, '')); if (!m) return; const b = Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), t = new TextDecoder().decode(await through(new DecompressionStream('deflate-raw') as never, b)), i = t.indexOf('\n'); return t.slice(0, i) === type ? { type, sdp: t.slice(i + 1) } : undefined; } catch { return; }
}
