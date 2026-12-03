// ===== FIREBASE CONFIG =====
const firebaseConfig = {
  apiKey: "AIzaSyCgJT5tFkgP7donZ_GkZF-e4dI_2cdFVG4",
  authDomain: "jeis1-a1117.firebaseapp.com",
  databaseURL: "https://jeis1-a1117-default-rtdb.firebaseio.com",
  projectId: "jeis1-a1117",
  storageBucket: "jeis1-a1117.firebasestorage.app",
  messagingSenderId: "438403236490",
  appId: "1:438403236490:web:7d3dfb119fd8edd15b2373",
  measurementId: "G-BX35086ZDV"
};

// ===== ИМПОРТЫ =====
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getDatabase, ref, push, onValue, set, remove, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import { joinRoom } from 'https://esm.run/@trystero-p2p/firebase';

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

// ===== СОСТОЯНИЕ =====
let profile = { name: "Alpha", status: "Online", color: "#5865f2" };
let currentChannel = "general";
let myUserId = "user_" + Math.random().toString(36).substring(2, 9);
let isMuted = false;

let currentVoice = null;
let currentRoom = null;
let localStream = null;
const peerAudios = {};

// ===== ЗВУКИ =====
const AudioCtx = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;
function playTone(freq, duration, volume = 0.1) {
  if (!audioCtx) audioCtx = new AudioCtx();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}
function soundMessage() { playTone(800, 0.08); setTimeout(() => playTone(1200, 0.1), 60); }
function soundVoiceJoin() { playTone(600, 0.1); setTimeout(() => playTone(900, 0.1), 100); setTimeout(() => playTone(1200, 0.15), 200); }

// ===== ВХОД =====
const loginScreen = document.getElementById("login-screen");
const appEl = document.getElementById("app");
const loginBtn = document.getElementById("login-btn");

loginBtn.addEventListener("click", async () => {
  const name = document.getElementById("login-name").value.trim();
  if (!name) return;
  profile.name = name;
  loginBtn.textContent = "Загрузка...";
  loginBtn.disabled = true;

  try {
    await set(ref(db, `users/${myUserId}`), { name: profile.name, status: profile.status, color: profile.color });
    loginScreen.style.display = "none";
    appEl.style.display = "flex";
    
    applyProfile();
    loadChat();
    loadMembers();
    loadVoiceList("general");
    loadVoiceList("chill");
    document.getElementById("chat-input").focus();
  } catch (e) {
    console.error(e);
    alert("Ошибка базы данных. Проверь правила Firebase (Rules).");
    loginBtn.textContent = "Войти";
    loginBtn.disabled = false;
  }
});

// ===== ЧАТ =====
const messagesEl = document.getElementById("messages");
function loadChat() {
  onValue(ref(db, `chats/${currentChannel}`), (snap) => {
    const data = snap.val() || {};
    messagesEl.innerHTML = "";
    const msgs = Object.entries(data).sort((a, b) => (a[1].ts || 0) - (b[1].ts || 0));
    if (msgs.length === 0) {
      messagesEl.innerHTML = `<div class="empty-state">Это начало канала #${currentChannel}</div>`;
      return;
    }
    msgs.forEach(([id, m]) => {
      const div = document.createElement("div");
      div.className = "message";
      div.innerHTML = `
        <div class="avatar small" style="background:${m.color}">${m.author.charAt(0).toUpperCase()}</div>
        <div class="msg-content">
          <div class="msg-header"><span class="msg-author">${m.author}</span><span class="msg-time">${m.time}</span></div>
          <div class="msg-text">${escapeHtml(m.text)}</div>
        </div>`;
      messagesEl.appendChild(div);
    });
    messagesEl.scrollTop = messagesEl.scrollHeight;
  });
}
function escapeHtml(t) { const d = document.createElement("div"); d.textContent = t; return d.innerHTML; }

function sendMessage() {
  const input = document.getElementById("chat-input");
  const text = input.value.trim();
  if (!text) return;
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  push(ref(db, `chats/${currentChannel}`), { author: profile.name, color: profile.color, text, time, ts: serverTimestamp() });
  input.value = "";
  soundMessage();
}
document.getElementById("send-btn").addEventListener("click", sendMessage);
document.getElementById("chat-input").addEventListener("keydown", (e) => { if (e.key === "Enter") sendMessage(); });

document.querySelectorAll(".channel").forEach(el => {
  el.addEventListener("click", () => {
    document.querySelectorAll(".channel").forEach(c => c.classList.remove("active"));
    el.classList.add("active");
    currentChannel = el.dataset.ch;
    document.getElementById("chat-title").textContent = currentChannel;
    loadChat();
  });
});

// ===== УЧАСТНИКИ =====
onValue(ref(db, "users"), (snap) => {
  const panel = document.getElementById("members-panel");
  panel.innerHTML = "";
  Object.values(snap.val() || {}).forEach(u => {
    panel.innerHTML += `
      <div class="member">
        <div class="avatar small" style="background:${u.color}">${u.name.charAt(0).toUpperCase()}</div>
        <div class="member-info"><div class="member-name">${u.name}</div><div class="member-status">${u.status}</div></div>
      </div>`;
  });
});

// ===== СПИСОК ВОЙСА =====
function loadVoiceList(channel) {
  onValue(ref(db, `voice/${channel}/users`), (snap) => {
    const container = document.getElementById(`voice-users-${channel}`);
    if (!container) return;
    container.innerHTML = "";
    Object.values(snap.val() || {}).forEach(u => {
      container.innerHTML += `
        <div class="voice-user-item">
          <div class="vu-avatar" style="background:${u.color}">${u.name.charAt(0).toUpperCase()}</div>
          <div class="vu-name">${u.name}</div>
          ${u.muted ? '<span class="vu-mute">🔇</span>' : ''}
        </div>`;
    });
  });
}

// ===== ОБХОДНОЙ ЗАХВАТ МИКРОФОНА (ХАК ДЛЯ FIREFOX) =====
async function getMicrophone() {
  if (localStream) return localStream;

  try {
    // Стандартный путь
    localStream = await navigator.mediaDevices.getUserMedia({ 
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }, 
      video: false 
    });
    return localStream;
  } catch (err) {
    console.warn("Стандартный getUserMedia не сработал, пробуем через AudioContext...", err);
    
    try {
      // Обход для Firefox: создаем AudioContext и просим микрофон через него
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const source = ctx.createMediaStreamSource(stream);
      const dest = ctx.createMediaStreamDestination();
      source.connect(dest);
      localStream = dest.stream;
      return localStream;
    } catch (err2) {
      throw new Error("NO_PERMISSION");
    }
  }
}

// ===== ВОЙС =====
document.querySelectorAll(".voice-channel").forEach(el => {
  el.addEventListener("click", async () => {
    const channelName = el.dataset.ch.replace("voice-", "");

    // Выход
    if (currentVoice === channelName) {
      if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
      if (currentRoom) { currentRoom.leave(); currentRoom = null; }
      Object.values(peerAudios).forEach(a => a.pause());
      for (let k in peerAudios) delete peerAudios[k];
      
      await remove(ref(db, `voice/${channelName}/users/${myUserId}`));
      el.classList.remove("joined");
      currentVoice = null;
      return;
    }

    // Выход из старого
    if (currentVoice) {
      const oldEl = document.querySelector(`.voice-channel[data-ch="voice-${currentVoice}"]`);
      if (oldEl) oldEl.click();
      await new Promise(r => setTimeout(r, 300));
    }

    try {
      // ПЫТАЕМСЯ ВЗЯТЬ МИКРОФОН
      await getMicrophone();
      
      currentRoom = joinRoom({ appId: firebaseConfig.databaseURL }, channelName);
      currentRoom.addStream(localStream);

      currentRoom.onPeerJoin(peerId => {
        currentRoom.addStream(localStream, peerId);
      });

      currentRoom.onPeerStream((stream, peerId) => {
        if (!peerAudios[peerId]) {
          const audio = new Audio();
          audio.srcObject = stream;
          audio.autoplay = true;
          peerAudios[peerId] = audio;
        }
      });

      currentRoom.onPeerLeave(peerId => {
        if (peerAudios[peerId]) { peerAudios[peerId].pause(); delete peerAudios[peerId]; }
      });

      await set(ref(db, `voice/${channelName}/users/${myUserId}`), { name: profile.name, color: profile.color, muted: isMuted });
      el.classList.add("joined");
      currentVoice = channelName;
      soundVoiceJoin();
      
    } catch (err) {
      if (err.message === "NO_PERMISSION") {
        // Если это Firefox, даем четкую инструкцию, что делать
        alert("🚫 Firefox блокирует микрофон.\n\n" +
              "1. Нажми на иконку ЗАМКА слева от адреса сайта.\n" +
              "2. Нажми 'Очистить разрешения'.\n" +
              "3. Обнови страницу (F5).\n" +
              "4. Когда Firefox спросит доступ к микрофону, нажми 'Разрешить'.");
      } else {
        alert("Ошибка: " + err.message);
      }
    }
  });
});

// ===== МУТ =====
document.getElementById("btn-mute").addEventListener("click", async (e) => {
  e.stopPropagation();
  isMuted = !isMuted;
  document.getElementById("btn-mute").textContent = isMuted ? "🔇" : "🎤";
  if (localStream) {
    localStream.getAudioTracks().forEach(t => t.enabled = !isMuted);
  }
  if (currentVoice) {
    await set(ref(db, `voice/${currentVoice}/users/${myUserId}/muted`), isMuted);
  }
});

// ===== ПРОФИЛЬ =====
const modal = document.getElementById("profile-modal");
document.getElementById("user-panel").addEventListener("click", (e) => {
  if (e.target.closest(".controls")) return;
  document.getElementById("edit-name").value = profile.name;
  document.getElementById("edit-status").value = profile.status;
  document.getElementById("edit-color").value = profile.color;
  modal.classList.add("active");
});
document.getElementById("modal-cancel").addEventListener("click", () => modal.classList.remove("active"));
document.getElementById("modal-save").addEventListener("click", async () => {
  profile.name = document.getElementById("edit-name").value.trim() || profile.name;
  profile.status = document.getElementById("edit-status").value.trim() || "Online";
  profile.color = document.getElementById("edit-color").value;
  
  await set(ref(db, `users/${myUserId}`), { name: profile.name, status: profile.status, color: profile.color });
  if (currentVoice) {
    await set(ref(db, `voice/${currentVoice}/users/${myUserId}`), { name: profile.name, color: profile.color, muted: isMuted });
  }
  applyProfile();
  modal.classList.remove("active");
});

function applyProfile() {
  document.getElementById("my-avatar").textContent = profile.name.charAt(0).toUpperCase();
  document.getElementById("my-avatar").style.background = profile.color;
  document.getElementById("my-name").textContent = profile.name;
  document.getElementById("my-status").textContent = profile.status;
}