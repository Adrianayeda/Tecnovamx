const state = {
    lastCapturedEventId: null,
    cameraReady: false,
};

const form = document.getElementById('register-form');
const messageBox = document.getElementById('form-message');
const uidInput = document.getElementById('uid');
const video = document.getElementById('camera');
const canvas = document.getElementById('snapshot');
const cameraState = document.getElementById('camera-state');
const cameraHelp = document.getElementById('camera-help');

function setMessage(text, tone = 'muted') {
    messageBox.textContent = text;
    messageBox.className = `message-box ${tone}`;
}

function formatDate(dateText) {
    if (!dateText) {
        return 'Sin fecha';
    }

    const date = new Date(dateText.replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) {
        return dateText;
    }

    return new Intl.DateTimeFormat('es-MX', {
        dateStyle: 'short',
        timeStyle: 'medium',
    }).format(date);
}

function renderStats(stats) {
    document.getElementById('stat-chips').textContent = stats.chips ?? 0;
    document.getElementById('stat-entries').textContent = stats.entries_today ?? 0;
    document.getElementById('stat-exits').textContent = stats.exits_today ?? 0;
    document.getElementById('stat-photos').textContent = stats.pending_photos ?? 0;
}

function renderEvents(events) {
    const body = document.getElementById('events-body');
    if (!events.length) {
        body.innerHTML = '<tr><td colspan="5">Sin movimientos todavía.</td></tr>';
        return;
    }

    body.innerHTML = events.map((event) => `
        <tr>
            <td>${event.internal_id}</td>
            <td>${event.label}</td>
            <td><span class="pill ${event.movement}">${event.movement}</span></td>
            <td>${formatDate(event.created_at)}</td>
            <td>${event.photo_path ? `<a class="photo-link" href="${event.photo_path}" target="_blank">Ver foto</a>` : 'Pendiente'}</td>
        </tr>
    `).join('');
}

function renderChips(chips) {
    const list = document.getElementById('chips-list');
    if (!chips.length) {
        list.innerHTML = '<p class="empty-state">Todavía no hay chips registrados.</p>';
        return;
    }

    list.innerHTML = chips.map((chip) => `
        <article class="chip-item">
            <div class="chip-head">
                <strong>${chip.internal_id}</strong>
                <span class="badge">${chip.chip_type}</span>
            </div>
            <p>${chip.label}</p>
            <p>UID: ${chip.uid}</p>
            <p>${chip.area || 'Sin area asignada'}</p>
        </article>
    `).join('');
}

function renderNotifications(items) {
    const list = document.getElementById('notifications');
    if (!items.length) {
        list.innerHTML = '<p class="empty-state">Sin notificaciones.</p>';
        return;
    }

    list.innerHTML = items.map((item) => `
        <article class="notification-item">
            <strong>
                <span>${item.message}</span>
                <span>${formatDate(item.created_at)}</span>
            </strong>
        </article>
    `).join('');
}

function updateCurrentUid(currentUid) {
    const uid = currentUid?.uid || '';
    uidInput.value = uid;
    document.getElementById('live-uid').textContent = uid || 'Sin lectura';
    document.getElementById('live-updated').textContent = currentUid?.updated_at
        ? `Actualizado: ${formatDate(currentUid.updated_at)}`
        : 'Sin actividad reciente';
}

async function loadCurrentUid() {
    const response = await fetch('api/current_uid.php', { cache: 'no-store' });
    const data = await response.json();

    if (!data.ok) {
        throw new Error(data.message || 'No se pudo leer el UID actual.');
    }

    updateCurrentUid(data.current_uid);
}

async function loadDashboard() {
    const response = await fetch('api/dashboard_data.php', { cache: 'no-store' });
    const data = await response.json();

    if (!data.ok) {
        throw new Error(data.message || 'No se pudo cargar el tablero.');
    }

    renderStats(data.stats);
    renderEvents(data.events);
    renderChips(data.chips);
    renderNotifications(data.notifications);
    updateCurrentUid(data.current_uid);
    document.getElementById('server-clock').textContent = formatDate(data.server_time);

    if (data.pending_capture?.id) {
        await captureIfNeeded(data.pending_capture.id);
    }
}

async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
        cameraState.textContent = 'No soportada';
        cameraHelp.textContent = 'Este navegador no soporta acceso a cámara.';
        return;
    }

    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
        });
        video.srcObject = stream;
        state.cameraReady = true;
        cameraState.textContent = 'Lista';
        cameraState.className = 'badge';
        cameraHelp.textContent = 'La cámara está lista. Se disparará una foto cuando haya una salida.';
    } catch (error) {
        state.cameraReady = false;
        cameraState.textContent = 'Bloqueada';
        cameraState.className = 'badge muted';
        cameraHelp.textContent = 'No se pudo acceder a la cámara. Permite el permiso del navegador para capturar salidas.';
    }
}

async function captureIfNeeded(eventId) {
    if (!state.cameraReady || state.lastCapturedEventId === eventId) {
        return;
    }

    if (video.videoWidth < 1 || video.videoHeight < 1) {
        return;
    }

    state.lastCapturedEventId = eventId;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const context = canvas.getContext('2d');
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    const image = canvas.toDataURL('image/jpeg', 0.88);
    const response = await fetch('api/save_photo.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event_id: eventId, image }),
    });
    const result = await response.json();

    if (!result.ok) {
        state.lastCapturedEventId = null;
        throw new Error(result.message || 'No se pudo guardar la foto.');
    }

    setMessage(`Foto capturada para la salida #${eventId}.`, 'success');
}

form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const payload = {
        uid: uidInput.value.trim(),
        name: document.getElementById('name').value.trim(),
        type: document.getElementById('type').value,
        area: document.getElementById('area').value.trim(),
        notes: document.getElementById('notes').value.trim(),
    };

    if (!payload.uid || !payload.name) {
        setMessage('Pasa primero el chip por el lector y luego escribe un nombre.', 'error');
        return;
    }

    const response = await fetch('api/register_chip.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    });
    const result = await response.json();

    if (!result.ok) {
        if (response.status === 409 && result.chip) {
            setMessage(
                `Ese tag ya existe como ${result.chip.internal_id} (${result.chip.label}). Pasa otro tag o usa este para entrada/salida.`,
                'error'
            );
            return;
        }
        setMessage(result.message || 'No se pudo registrar el chip.', 'error');
        return;
    }

    form.reset();
    uidInput.value = payload.uid;
    setMessage(`Registrado ${result.chip.internal_id} para ${result.chip.label}.`, 'success');
    await loadDashboard();
});

async function boot() {
    await startCamera();

    try {
        await loadCurrentUid();
        await loadDashboard();
    } catch (error) {
        setMessage(error.message, 'error');
    }

    setInterval(async () => {
        try {
            await loadCurrentUid();
        } catch (error) {
            console.error(error);
        }
    }, 1000);

    setInterval(async () => {
        try {
            await loadDashboard();
        } catch (error) {
            console.error(error);
        }
    }, 2500);
}

boot();
