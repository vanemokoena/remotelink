import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';

const env = (import.meta as any).env;
const ice: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' },
  ...(env.VITE_TURN_URL ? [{ urls: env.VITE_TURN_URL.split(','), username: env.VITE_TURN_USER, credential: env.VITE_TURN_PASS }] : [])];

export default function Session({ s, me, socket, api }: { s: any; me: any; socket: Socket; api: (p: string, body?: any) => Promise<any> }) {
  const host = s.host_id === me.id, other = host ? s.guest_name : s.host_name;
  const video = useRef<HTMLVideoElement>(null), pc = useRef<RTCPeerConnection>(), stream = useRef<MediaStream>();
  const [status, setStatus] = useState(host ? 'Press “Share my screen” when you are ready.' : `Waiting for ${other} to share their screen.`);
  const [sharing, setSharing] = useState(false);
  const [msgs, setMsgs] = useState<any[]>([]);
  const [text, setText] = useState('');
  const send = (data: any) => socket.emit('signal', data);

  const peer = () => {
    pc.current?.close();
    const p = new RTCPeerConnection({ iceServers: ice });
    p.onicecandidate = e => e.candidate && send({ candidate: e.candidate });
    p.onconnectionstatechange = () => setStatus(`Screen link: ${p.connectionState}`);
    p.ontrack = e => { video.current!.srcObject = e.streams[0]; };
    return (pc.current = p);
  };
  const offer = async () => {
    const p = peer();
    stream.current!.getTracks().forEach(t => p.addTrack(t, stream.current!));
    await p.setLocalDescription(await p.createOffer());
    send({ sdp: p.localDescription });
  };
  const stop = () => {
    stream.current?.getTracks().forEach(t => t.stop());
    stream.current = undefined; pc.current?.close(); setSharing(false);
    if (video.current) video.current.srcObject = null;
  };
  const share = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) return setStatus('This browser cannot share its screen. Use a desktop browser.');
    try {
      stream.current = await navigator.mediaDevices.getDisplayMedia({ video: true, selfBrowserSurface: 'exclude' } as any);
      video.current!.srcObject = stream.current;
      stream.current.getVideoTracks()[0].onended = () => { stop(); send({ stopped: true }); setStatus('You stopped sharing.'); };
      setSharing(true); await offer();
    } catch { setStatus('Screen sharing was not allowed. Press the button to try again.'); }
  };

  useEffect(() => {
    let queue = Promise.resolve();
    const onSignal = (d: any) => {
      queue = queue.then(async () => {
        if (d.ready && stream.current) await offer();
        if (d.stopped) { stop(); setStatus(`${other} stopped sharing.`); }
        if (d.sdp?.type === 'offer') {
          const p = peer();
          await p.setRemoteDescription(d.sdp);
          await p.setLocalDescription(await p.createAnswer());
          send({ sdp: p.localDescription });
        }
        if (d.sdp?.type === 'answer') await pc.current?.setRemoteDescription(d.sdp);
        if (d.candidate) await pc.current?.addIceCandidate(d.candidate);
      }).catch(console.error);
    };
    const onMsg = (m: any) => m.session_id === s.id && setMsgs(x => [...x, m]);
    const onPresence = (on: boolean) => setStatus(on ? `${other} is connected.` : `${other} disconnected. You can wait or end the session.`);
    socket.on('signal', onSignal).on('message', onMsg).on('presence', onPresence);
    api(`/sessions/${s.id}/messages`).then(setMsgs).catch(() => {});
    if (!host) send({ ready: true });
    return () => { socket.off('signal', onSignal).off('message', onMsg).off('presence', onPresence); stop(); };
  }, [s.id]);

  return (
    <main className="session">
      <section className="stage">
        <header><h1>{host ? `Sharing with ${other}` : `Helping ${other}`}</h1><p>{s.host_name} is the host, {s.guest_name} is the helper.</p><p role="status">{status}</p></header>
        {host && <div className={sharing ? 'beacon on' : 'beacon'}><i /><p>{sharing ? `${other} can see your screen. Switch to the window you need help with.` : 'Your screen is private.'}</p></div>}
        <video hidden={host} ref={video} autoPlay playsInline muted aria-label="Shared screen" />
        <div className="row">
          {host && (sharing
            ? <button onClick={() => { stop(); send({ stopped: true }); setStatus('You stopped sharing.'); }}>Stop sharing</button>
            : <button className="primary" onClick={share}>Share my screen</button>)}
          {!host && <button onClick={() => video.current?.requestFullscreen?.()}>View full screen</button>}
          <button className="danger" onClick={() => api(`/sessions/${s.id}/end`, {})}>End session</button>
        </div>
      </section>
      <section className="chat" aria-label="Chat">
        <ul aria-live="polite">{msgs.map(m => <li key={m.id} className={m.sender_id === me.id ? 'me' : ''}>
          <small>{m.sender_id === me.id ? 'You' : other}, {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>{m.message}</li>)}</ul>
        <form onSubmit={e => { e.preventDefault(); if (text.trim()) api(`/sessions/${s.id}/messages`, { message: text }).then(() => setText('')); }}>
          <input aria-label="Message" placeholder={`Message ${other}`} value={text} onChange={e => setText(e.target.value)} />
          <button className="primary">Send</button>
        </form>
      </section>
    </main>
  );
}
