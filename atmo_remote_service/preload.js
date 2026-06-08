const { ipcRenderer } = require('electron');

let peerConnection;
let localStream;
let pendingAnswer = null;
let pendingIceCandidates = [];

const buildRtcConfig = async () => {
  // STUN + TURN gerenciado da ATMO (relay quando o P2P direto falha atrás de NAT/firewall).
  const iceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    {
      urls: ['turn:signaling.publicador.atmodigital.tech:3478', 'turns:signaling.publicador.atmodigital.tech:5349'],
      username: 'atmo',
      credential: 'fd462614d713f14e1e61cb080f07cfa19d27d970',
    },
  ];
  try {
    const proxy = await ipcRenderer.invoke('get-proxy-config');
    if (proxy.turnUrl) {
      iceServers.push({ urls: proxy.turnUrl, username: proxy.turnUsername || '', credential: proxy.turnCredential || '' });
    }
  } catch { }
  return { iceServers };
};

ipcRenderer.on('start-webrtc', async (_, hash) => {
  try {
    // Limpeza preventiva de qualquer sessão órfã
    if (peerConnection) {
      peerConnection.close();
      peerConnection = null;
    }
    if (localStream) {
      localStream.getTracks().forEach(track => track.stop());
      localStream = null;
    }

    const sources = await ipcRenderer.invoke('get-desktop-sources');
    const targetSource = sources[0];

    if (!targetSource) {
      console.error('[WebRTC] Nenhuma tela encontrada.');
      return;
    }

    const constraints = {
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: targetSource.id,
          minWidth: 1280,
          maxWidth: 1920,
          minHeight: 720,
          maxHeight: 1080
        }
      }
    };

    localStream = await navigator.mediaDevices.getUserMedia(constraints);
    peerConnection = new RTCPeerConnection(await buildRtcConfig());

    localStream.getTracks().forEach(track => {
      peerConnection.addTrack(track, localStream);
    });

    // Data channel para controle P2P (mouse/teclado direto, sem passar pelo servidor)
    const controlChannel = peerConnection.createDataChannel('control', { ordered: true });
    controlChannel.onopen = () => console.log('[DataChannel] Canal de controle P2P aberto');
    controlChannel.onmessage = (event) => {
      try {
        const action = JSON.parse(event.data);
        ipcRenderer.send('control-event', action);
      } catch (e) {
        console.error('[DataChannel] Erro ao parsear evento:', e);
      }
    };

    peerConnection.onicecandidate = (e) => {
      if (e.candidate) {
        ipcRenderer.send('send-webrtc-ice-candidate', { hash, candidate: e.candidate.toJSON() });
      }
    };

    peerConnection.oniceconnectionstatechange = () => {
      console.log(`[WebRTC] ICE Connection State: ${peerConnection.iceConnectionState}`);
      if (['failed', 'disconnected', 'closed'].includes(peerConnection.iceConnectionState)) {
        ipcRenderer.send('webrtc-state-update', { active: false });
      }
    };

    peerConnection.onconnectionstatechange = () => {
      console.log(`[WebRTC] Connection State: ${peerConnection.connectionState}`);
      if (['failed', 'closed'].includes(peerConnection.connectionState)) {
        ipcRenderer.send('webrtc-state-update', { active: false });
      }
    };

    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);

    ipcRenderer.send('send-webrtc-offer', { hash, offer: { type: offer.type, sdp: offer.sdp } });
    console.log('[WebRTC] Oferta criada e enviada.');

    // Processar answer se chegou antecipadamente
    if (pendingAnswer) {
      console.log('[WebRTC] Processando answer que estava na fila...');
      await peerConnection.setRemoteDescription({ type: pendingAnswer.type, sdp: pendingAnswer.sdp });
      pendingAnswer = null;
      for (const c of pendingIceCandidates) await safeAddIceCandidate(c);
      pendingIceCandidates = [];
    }

  } catch (err) {
    console.error('[WebRTC] Erro ao inicializar captura de tela:', err);
  }
});

const safeAddIceCandidate = async (candidate) => {
  if (!peerConnection || !candidate) return;
  try {
    await peerConnection.addIceCandidate(candidate);
  } catch (e) {
    console.warn('[WebRTC] ICE Candidate ignorado:', e.message);
  }
};

ipcRenderer.on('webrtc-answer', async (_, answer) => {
  if (!peerConnection) return;

  if (peerConnection.signalingState === 'have-local-offer') {
    try {
      await peerConnection.setRemoteDescription({ type: answer.type, sdp: answer.sdp });
      console.log('[WebRTC] Resposta remota definida.');
      for (const c of pendingIceCandidates) await safeAddIceCandidate(c);
      pendingIceCandidates = [];
    } catch (err) {
      console.error('[WebRTC] Erro ao setar resposta:', err);
    }
  } else {
    console.log(`[WebRTC] Estado ${peerConnection.signalingState} — answer na fila.`);
    pendingAnswer = answer;
  }
});

ipcRenderer.on('webrtc-ice-candidate', async (_, candidate) => {
  if (!candidate) return;
  if (peerConnection && peerConnection.remoteDescription) {
    await safeAddIceCandidate(candidate);
  } else {
    pendingIceCandidates.push(candidate);
  }
});

ipcRenderer.on('stop-webrtc', (_) => {
  if (peerConnection) {
    peerConnection.close();
    peerConnection = null;
  }
  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
    localStream = null;
  }
  pendingAnswer = null;
  pendingIceCandidates = [];
});
// ── UI helpers ───────────────────────────────────────────────────────────────

const showMainPanel = (hash) => {
  document.getElementById('config-panel').style.display = 'none';
  document.getElementById('main-panel').style.display = 'block';
  if (hash) document.getElementById('device-hash').innerText = hash;
};

const showConfigPanel = () => {
  document.getElementById('main-panel').style.display = 'none';
  document.getElementById('config-panel').style.display = 'block';
  document.getElementById('hash-input').focus();
};

// ── Formulário de hash ────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  const btnSave = document.getElementById('btn-save-hash');
  const btnChange = document.getElementById('btn-change-hash');
  const hashInput = document.getElementById('hash-input');
  const configError = document.getElementById('config-error');

  btnSave.addEventListener('click', async () => {
    const hash = hashInput.value.trim();
    if (!hash) {
      configError.textContent = 'Informe o hash da máquina.';
      configError.style.display = 'block';
      return;
    }
    configError.style.display = 'none';
    btnSave.disabled = true;
    btnSave.textContent = 'Salvando...';

    const result = await ipcRenderer.invoke('save-hash', hash);

    btnSave.disabled = false;
    btnSave.textContent = 'Salvar e Conectar';

    if (!result.success) {
      configError.textContent = result.error || 'Erro ao salvar.';
      configError.style.display = 'block';
    }
    // O update-status chegará com o novo hash quando o socket conectar
  });

  hashInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') btnSave.click();
  });

  btnChange.addEventListener('click', async () => {
    await ipcRenderer.invoke('clear-hash');
    hashInput.value = '';
    showConfigPanel();
  });

  // ── Proxy / TURN ──────────────────────────────────────────────────────────

  const proxyPanel = document.getElementById('proxy-panel');
  const proxyFields = document.getElementById('proxy-fields');
  const proxyError = document.getElementById('proxy-error');

  const openProxyPanel = async () => {
    const cfg = await ipcRenderer.invoke('get-proxy-config');
    document.getElementById('proxy-enabled').checked = cfg.enabled || false;
    document.getElementById('proxy-host').value = cfg.host || '';
    document.getElementById('proxy-port').value = cfg.port || '';
    document.getElementById('proxy-username').value = cfg.username || '';
    document.getElementById('proxy-password').value = cfg.password || '';
    document.getElementById('turn-url').value = cfg.turnUrl || '';
    document.getElementById('turn-username').value = cfg.turnUsername || '';
    document.getElementById('turn-credential').value = cfg.turnCredential || '';
    proxyFields.style.display = cfg.enabled ? '' : 'none';
    proxyError.style.display = 'none';
    proxyPanel.style.display = 'block';
  };

  document.getElementById('btn-open-proxy').addEventListener('click', openProxyPanel);
  document.getElementById('btn-proxy-close').addEventListener('click', () => { proxyPanel.style.display = 'none'; });

  document.getElementById('proxy-enabled').addEventListener('change', (e) => {
    proxyFields.style.display = e.target.checked ? '' : 'none';
  });

  document.getElementById('btn-proxy-save').addEventListener('click', async () => {
    const cfg = {
      enabled: document.getElementById('proxy-enabled').checked,
      host: document.getElementById('proxy-host').value.trim(),
      port: document.getElementById('proxy-port').value.trim(),
      username: document.getElementById('proxy-username').value.trim(),
      password: document.getElementById('proxy-password').value,
      turnUrl: document.getElementById('turn-url').value.trim(),
      turnUsername: document.getElementById('turn-username').value.trim(),
      turnCredential: document.getElementById('turn-credential').value,
    };

    if (cfg.enabled && (!cfg.host || !cfg.port)) {
      proxyError.textContent = 'Informe o host e a porta do proxy.';
      proxyError.style.display = 'block';
      return;
    }

    const btn = document.getElementById('btn-proxy-save');
    btn.disabled = true;
    btn.textContent = 'Salvando...';
    const result = await ipcRenderer.invoke('save-proxy-config', cfg);
    btn.disabled = false;
    btn.textContent = 'Salvar';

    if (!result.success) {
      proxyError.textContent = result.error || 'Erro ao salvar.';
      proxyError.style.display = 'block';
    } else {
      proxyPanel.style.display = 'none';
    }
  });
});

// ── Status ────────────────────────────────────────────────────────────────────

ipcRenderer.on('update-status', (_, data) => {
  const socketBadge = document.getElementById('socket-status');
  const socketText = document.getElementById('socket-text');
  const sessionStatus = document.getElementById('session-status');
  const remoteWarning = document.getElementById('remote-warning');

  if (!socketBadge) return;

  if (data.missingHash) {
    socketBadge.className = 'status-badge status-offline';
    socketText.innerText = 'Aguardando configuração';
    showConfigPanel();
    return;
  }

  showMainPanel(data.hash);

  if (data.socketConnected) {
    socketBadge.className = 'status-badge status-online';
    socketText.innerText = 'Online';
  } else if (data.isReconnecting) {
    socketBadge.className = 'status-badge status-reconnecting';
    socketText.innerText = 'Reconectando...';
  } else {
    socketBadge.className = 'status-badge status-offline';
    socketText.innerText = 'Desconectado';
  }

  if (data.webrtcActive) {
    sessionStatus.innerText = 'Usuário conectado';
    remoteWarning.style.display = 'block';
  } else {
    sessionStatus.innerText = 'Ninguém conectado';
    remoteWarning.style.display = 'none';
  }
});
