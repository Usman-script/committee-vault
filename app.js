// ==========================================
// CommitteeVault v3.0 — Core Application Logic
// ==========================================

const STORAGE_KEY = 'committee_vault_v3';

let appState = {
  profile: {
    name: '',
    pin: '',
    onboarded: false
  },
  committees: []
};

let activeBcId = null;
let activeMonthIndex = 0;
let setupBcType = 'new';
let editingBcId = null; // null = creating new; string = editing existing BC

const views = document.querySelectorAll('.view');
const navItems = document.querySelectorAll('.nav-item');

document.addEventListener('DOMContentLoaded', () => {
  loadState();
  setDefaultCalendarInputs();
  registerServiceWorker();
  bindEvents();
  initWelcomeOrLockScreen();
});

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('committee_vault_v2');
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      appState = {
        profile: parsed.profile || { name: '', pin: '', onboarded: false },
        committees: (parsed.committees || []).map(migrateLegacyBc)
      };
    } catch (e) {
      console.error('State load error', e);
    }
  }
}

// Ensure older saved BCs seamlessly work with multi-payout arrays
function migrateLegacyBc(bc) {
  const payoutsPerMonth = bc.payoutsPerMonth || 1;
  const schedule = (bc.schedule || []).map(s => ({
    ...s,
    recipients: Array.isArray(s.recipients)
      ? s.recipients
      : [s.recipientName || 'Slot Recipient']
  }));
  return { ...bc, payoutsPerMonth, schedule };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateToast();
          }
        });
      });
    }).catch(() => {});
  }
}

function showUpdateToast() {
  if (document.getElementById('update-toast')) return;
  const toast = document.createElement('div');
  toast.id = 'update-toast';
  toast.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);background:#1E293B;color:#fff;padding:10px 16px;border-radius:12px;z-index:999;display:flex;align-items:center;gap:12px;box-shadow:0 6px 20px rgba(0,0,0,0.25);font-size:13px;';
  toast.innerHTML = `
    <span>New app update available!</span>
    <button onclick="window.location.reload()" style="background:#2E6F5E;color:#fff;border:none;padding:6px 12px;border-radius:8px;font-weight:600;cursor:pointer;">Update Now</button>
  `;
  document.body.appendChild(toast);
}

function setDefaultCalendarInputs() {
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  document.getElementById('bc-start-month').value = ym;
  document.getElementById('bc-current-calendar-month').value = ym;
  document.getElementById('header-date').textContent = now.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

// ==========================================
// Welcome Screen, Profile & PIN Security
// ==========================================
function initWelcomeOrLockScreen() {
  const welcomeOverlay = document.getElementById('welcome-screen');
  const onboardingForm = document.getElementById('onboarding-form');
  const pinForm = document.getElementById('pin-unlock-form');

  if (!appState.profile.onboarded) {
    welcomeOverlay.classList.remove('hidden');
    onboardingForm.classList.remove('hidden');
    pinForm.classList.add('hidden');
  } else if (appState.profile.pin && appState.profile.pin.length === 4) {
    welcomeOverlay.classList.remove('hidden');
    onboardingForm.classList.add('hidden');
    pinForm.classList.remove('hidden');
    document.getElementById('welcome-heading').textContent = `Welcome back, ${appState.profile.name}`;
    document.getElementById('welcome-subtext').textContent = 'Your committee ledger is locked for privacy.';
  } else {
    welcomeOverlay.classList.add('hidden');
    applyProfileHeader();
    renderDashboard();
  }
}

function applyProfileHeader() {
  const displayName = appState.profile.name || 'Organizer';
  document.getElementById('header-greeting').textContent = `Welcome, ${displayName}`;
  const lockBtn = document.getElementById('btn-lock-now');
  lockBtn.style.display = (appState.profile.pin && appState.profile.pin.length === 4) ? 'grid' : 'none';
}

// ==========================================
// Event Listeners
// ==========================================
function bindEvents() {
  document.getElementById('btn-complete-onboarding').addEventListener('click', () => {
    const name = document.getElementById('setup-username').value.trim() || 'Organizer';
    const pin = document.getElementById('setup-pin').value.trim();
    if (pin && !/^\d{4}$/.test(pin)) {
      alert('Please enter a valid 4-digit numeric PIN or leave it blank.');
      return;
    }
    appState.profile = { name, pin, onboarded: true };
    saveState();
    document.getElementById('welcome-screen').classList.add('hidden');
    applyProfileHeader();
    renderDashboard();
  });

  document.getElementById('btn-unlock-app').addEventListener('click', () => {
    const entered = document.getElementById('unlock-pin-input').value.trim();
    if (entered === appState.profile.pin) {
      document.getElementById('unlock-pin-input').value = '';
      document.getElementById('welcome-screen').classList.add('hidden');
      applyProfileHeader();
      renderDashboard();
    } else {
      alert('Incorrect PIN. Please try again.');
    }
  });

  document.getElementById('btn-lock-now').addEventListener('click', initWelcomeOrLockScreen);

  navItems.forEach(btn => {
    btn.addEventListener('click', () => {
      switchView(btn.dataset.target);
      navItems.forEach(n => n.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  document.getElementById('btn-back-dash').addEventListener('click', () => {
    switchView('view-dashboard');
    renderDashboard();
  });

  // Create & Edit BC Modal
  document.getElementById('btn-open-create').addEventListener('click', () => openCreateOrEditModal(null));
  document.getElementById('btn-edit-bc').addEventListener('click', () => openCreateOrEditModal(activeBcId));
  document.getElementById('btn-close-create').addEventListener('click', () => {
    document.getElementById('modal-create').classList.add('hidden');
  });

  document.querySelectorAll('.seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      setupBcType = btn.dataset.bcType;
      const isOngoing = setupBcType === 'ongoing';
      document.getElementById('ongoing-calendar-group').style.display = isOngoing ? 'block' : 'none';
      document.getElementById('auto-calc-months-note').classList.toggle('hidden', !isOngoing);
      updateSetupPreview();
    });
  });

  ['bc-amount', 'bc-months', 'bc-payouts-per-month', 'bc-start-month', 'bc-current-calendar-month'].forEach(id => {
    document.getElementById(id).addEventListener('input', updateSetupPreview);
    document.getElementById(id).addEventListener('change', updateSetupPreview);
  });

  document.getElementById('btn-add-participant').addEventListener('click', () => addParticipantRow());
  document.getElementById('btn-save-bc').addEventListener('click', handleSaveCommittee);

  // Full Schedule Editor Modal
  document.getElementById('btn-open-schedule-editor').addEventListener('click', openScheduleEditorModal);
  document.getElementById('btn-close-schedule').addEventListener('click', () => {
    document.getElementById('modal-schedule').classList.add('hidden');
  });
  document.getElementById('btn-save-schedule').addEventListener('click', saveScheduleEditorChanges);

  // Month Navigation
  document.getElementById('btn-prev-month').addEventListener('click', () => {
    if (activeMonthIndex > 0) {
      activeMonthIndex--;
      renderCommitteeDetail();
    }
  });

  document.getElementById('btn-next-month').addEventListener('click', () => {
    const bc = getActiveBc();
    if (bc && activeMonthIndex < bc.totalMonths - 1) {
      activeMonthIndex++;
      renderCommitteeDetail();
    }
  });

  document.getElementById('month-jump-select').addEventListener('change', (e) => {
    activeMonthIndex = parseInt(e.target.value, 10) || 0;
    renderCommitteeDetail();
  });

  document.getElementById('chk-payout-delivered').addEventListener('change', (e) => {
    const bc = getActiveBc();
    if (!bc) return;
    bc.schedule[activeMonthIndex].payoutDelivered = e.target.checked;
    saveState();
    renderCommitteeDetail();
  });

  document.getElementById('btn-delete-bc').addEventListener('click', () => {
    if (!confirm('Delete this committee permanently?')) return;
    appState.committees = appState.committees.filter(c => c.id !== activeBcId);
    saveState();
    switchView('view-dashboard');
    renderDashboard();
  });

  document.getElementById('btn-send-selected-wa').addEventListener('click', sendSelectedWhatsAppReminders);

  // Smart Planner
  document.getElementById('planner-mode').addEventListener('change', (e) => {
    const val = e.target.value;
    document.getElementById('planner-inputs-installment').classList.toggle('hidden', val !== 'known_installment');
    document.getElementById('planner-inputs-target').classList.toggle('hidden', val !== 'known_target');
    document.getElementById('planner-inputs-budget').classList.toggle('hidden', val !== 'known_budget');
  });
  document.getElementById('btn-calculate-plan').addEventListener('click', runSmartPlanner);

  // Profile & Backup Modal
  document.getElementById('btn-backup').addEventListener('click', () => {
    document.getElementById('edit-username').value = appState.profile.name || '';
    document.getElementById('edit-pin').value = appState.profile.pin || '';
    document.getElementById('backup-code-area').value = JSON.stringify(appState);
    document.getElementById('modal-backup').classList.remove('hidden');
  });

  document.getElementById('btn-close-backup').addEventListener('click', () => {
    document.getElementById('modal-backup').classList.add('hidden');
  });

  document.getElementById('btn-save-profile').addEventListener('click', () => {
    const newName = document.getElementById('edit-username').value.trim() || 'Organizer';
    const newPin = document.getElementById('edit-pin').value.trim();
    if (newPin && !/^\d{4}$/.test(newPin)) {
      alert('PIN must be exactly 4 digits or empty.');
      return;
    }
    appState.profile.name = newName;
    appState.profile.pin = newPin;
    saveState();
    applyProfileHeader();
    alert('Profile and security settings updated.');
  });

  document.getElementById('btn-copy-backup').addEventListener('click', () => {
    const area = document.getElementById('backup-code-area');
    area.select();
    navigator.clipboard.writeText(area.value);
    alert('Backup data copied to clipboard.');
  });

  document.getElementById('btn-restore-backup').addEventListener('click', () => {
    try {
      const parsed = JSON.parse(document.getElementById('backup-code-area').value);
      if (parsed && Array.isArray(parsed.committees)) {
        appState.committees = parsed.committees.map(migrateLegacyBc);
        if (parsed.profile) appState.profile = parsed.profile;
        saveState();
        applyProfileHeader();
        renderDashboard();
        document.getElementById('modal-backup').classList.add('hidden');
        alert('Data restored successfully.');
      } else {
        alert('Invalid backup format.');
      }
    } catch (e) {
      alert('Invalid JSON backup code.');
    }
  });
}

function switchView(viewId) {
  views.forEach(v => v.classList.remove('active'));
  document.getElementById(viewId).classList.add('active');
}

function getActiveBc() {
  return appState.committees.find(c => c.id === activeBcId);
}

// ==========================================
// Dashboard Rendering
// ==========================================
function renderDashboard() {
  const listEl = document.getElementById('committee-list');
  const countEl = document.getElementById('dash-active-count');
  const commitEl = document.getElementById('dash-monthly-commitment');

  countEl.textContent = appState.committees.length;

  let totalMonthlyAll = 0;
  appState.committees.forEach(bc => {
    const payoutsPerMonth = bc.payoutsPerMonth || 1;
    totalMonthlyAll += bc.amountPerShare * bc.totalMonths * payoutsPerMonth;
  });
  commitEl.textContent = `PKR ${totalMonthlyAll.toLocaleString()}`;

  if (appState.committees.length === 0) {
    listEl.innerHTML = `
      <div class="card-surface" style="text-align:center; padding:32px 16px;">
        <h3 style="margin-bottom:6px;">No Committees Yet</h3>
        <p class="hint-text" style="margin-bottom:16px;">Tap "+ New BC" to create a committee with single or multiple payouts per month.</p>
        <button class="btn-primary" onclick="openCreateOrEditModal(null)">+ Setup First Committee</button>
      </div>
    `;
    return;
  }

  listEl.innerHTML = appState.committees.map(bc => {
    const payoutsPerMonth = bc.payoutsPerMonth || 1;
    const singlePayout = bc.amountPerShare * bc.totalMonths;
    const monthlyPool = singlePayout * payoutsPerMonth;
    const endMonthLabel = addMonthsToYearMonth(bc.startMonth, bc.totalMonths - 1);
    const completedCount = bc.schedule.filter(s => s.payoutDelivered).length;
    const nextSlot = bc.schedule.find(s => !s.payoutDelivered) || bc.schedule[bc.totalMonths - 1];
    const nextNames = (nextSlot.recipients || []).join(' & ');

    return `
      <div class="bc-card" onclick="openCommitteeDetail('${bc.id}')">
        <div class="bc-card-top">
          <div>
            <div class="bc-card-title">${escapeHtml(bc.name)}</div>
            <span class="hint-text">${bc.participants.length} Members • ${bc.totalMonths} Mos (${payoutsPerMonth} payout/mo)</span>
          </div>
          <span class="badge-pill ${completedCount > 0 ? 'badge-ongoing' : ''}">
            ${completedCount}/${bc.totalMonths} Mos Done
          </span>
        </div>
        <div class="bc-card-stats">
          <div>
            <span>1 Full Share</span>
            <strong>PKR ${bc.amountPerShare.toLocaleString()}</strong>
          </div>
          <div>
            <span>Single Payout</span>
            <strong>PKR ${singlePayout.toLocaleString()}</strong>
          </div>
          <div>
            <span>Monthly Pool</span>
            <strong>PKR ${monthlyPool.toLocaleString()}</strong>
          </div>
        </div>
        <div class="bc-card-footer">
          <span>${formatYearMonth(bc.startMonth)} → ${endMonthLabel}</span>
          <span style="color:var(--sage-primary); font-weight:600;">Next: ${escapeHtml(nextNames)} →</span>
        </div>
      </div>
    `;
  }).join('');
}

// ==========================================
// Create OR Edit Committee Modal
// ==========================================
function openCreateOrEditModal(bcIdToEdit = null, prefill = null) {
  editingBcId = bcIdToEdit;
  document.getElementById('modal-create').classList.remove('hidden');
  const builder = document.getElementById('participant-builder-list');
  builder.innerHTML = '';

  const modalTitle = document.getElementById('modal-create-title');
  const saveBtn = document.getElementById('btn-save-bc');
  const statusWrap = document.getElementById('bc-status-toggle-wrap');

  if (editingBcId) {
    const bc = appState.committees.find(c => c.id === editingBcId);
    if (!bc) return;

    modalTitle.textContent = 'Edit Committee (BC)';
    saveBtn.textContent = 'Save Changes';
    statusWrap.style.display = 'none';
    document.getElementById('ongoing-calendar-group').style.display = 'none';
    document.getElementById('auto-calc-months-note').classList.add('hidden');

    document.getElementById('bc-name').value = bc.name;
    document.getElementById('bc-amount').value = bc.amountPerShare;
    document.getElementById('bc-months').value = bc.totalMonths;
    document.getElementById('bc-payouts-per-month').value = bc.payoutsPerMonth || 1;
    document.getElementById('bc-start-month').value = bc.startMonth;

    bc.participants.forEach(p => {
      addParticipantRow(p.name, p.phone, p.shares, p.id);
    });
  } else {
    modalTitle.textContent = 'Setup Committee (BC)';
    saveBtn.textContent = 'Create & Launch Ledger';
    statusWrap.style.display = 'block';
    document.getElementById('bc-name').value = '';

    if (prefill) {
      document.getElementById('bc-amount').value = prefill.amount;
      document.getElementById('bc-months').value = prefill.months;
      document.getElementById('bc-payouts-per-month').value = prefill.payoutsPerMonth || 1;
    }

    const organizerName = appState.profile.name || 'You (Organizer)';
    addParticipantRow(organizerName, '', 1);
    addParticipantRow('Member 2', '', 1);
    addParticipantRow('Member 3', '', 1);
  }

  updateSetupPreview();
}

function addParticipantRow(name = '', phone = '', shares = 1, existingId = null) {
  const builder = document.getElementById('participant-builder-list');
  const row = document.createElement('div');
  row.className = 'p-builder-row';
  if (existingId) row.dataset.pid = existingId;

  row.innerHTML = `
    <input type="text" class="p-name" placeholder="Name" value="${escapeHtml(name)}" />
    <input type="tel" class="p-phone" placeholder="923001234567" value="${escapeHtml(phone)}" />
    <select class="p-shares" title="Share Allocation">
      <option value="0.5" ${shares === 0.5 ? 'selected' : ''}>0.5 Share (50%)</option>
      <option value="1" ${shares === 1 ? 'selected' : ''}>1 Share</option>
      <option value="2" ${shares === 2 ? 'selected' : ''}>2 Shares</option>
      <option value="3" ${shares === 3 ? 'selected' : ''}>3 Shares</option>
    </select>
    <button type="button" class="btn-remove-p" onclick="this.parentElement.remove(); updateSetupPreview();">×</button>
  `;
  row.querySelector('.p-shares').addEventListener('change', updateSetupPreview);
  builder.appendChild(row);
  updateSetupPreview();
}

function calculateCalendarDiffMonths(startYm, currentYm) {
  if (!startYm || !currentYm) return 0;
  const [sy, sm] = startYm.split('-').map(Number);
  const [cy, cm] = currentYm.split('-').map(Number);
  return Math.max(0, (cy - sy) * 12 + (cm - sm));
}

function updateSetupPreview() {
  const amount = parseInt(document.getElementById('bc-amount').value, 10) || 0;
  const totalMonths = parseInt(document.getElementById('bc-months').value, 10) || 1;
  const payoutsPerMonth = parseInt(document.getElementById('bc-payouts-per-month').value, 10) || 1;
  const startYm = document.getElementById('bc-start-month').value;

  const singlePayout = amount * totalMonths;
  const monthlyCollection = singlePayout * payoutsPerMonth;
  const requiredShares = totalMonths * payoutsPerMonth;

  document.getElementById('setup-single-payout-preview').textContent = `PKR ${singlePayout.toLocaleString()}`;
  document.getElementById('setup-pot-preview').textContent = `PKR ${monthlyCollection.toLocaleString()}`;

  if (startYm) {
    document.getElementById('bc-end-month-display').value = addMonthsToYearMonth(startYm, totalMonths - 1);
  }

  if (!editingBcId && setupBcType === 'ongoing') {
    const currYm = document.getElementById('bc-current-calendar-month').value;
    const diff = Math.min(calculateCalendarDiffMonths(startYm, currYm), Math.max(0, totalMonths - 1));
    document.getElementById('auto-calc-months-note').innerHTML =
      `Calendar detected: <strong>${diff} month(s)</strong> completed (${formatYearMonth(startYm)} → ${formatYearMonth(currYm)}).`;
  }

  let assignedShares = 0;
  document.querySelectorAll('.p-shares').forEach(sel => {
    assignedShares += parseFloat(sel.value) || 0;
  });

  const counterEl = document.getElementById('slot-counter-bar');
  const isExact = Math.abs(assignedShares - requiredShares) < 0.001;
  counterEl.innerHTML = `Assigned Shares: <strong style="color:${isExact ? 'var(--sage-primary)' : 'var(--terracotta)'}">${assignedShares}</strong> / <strong>${requiredShares}</strong> (${totalMonths} mos × ${payoutsPerMonth} payout/mo)`;
}

function buildExpandedPayoutSlots(participants) {
  const slots = [];
  const halfQueue = [];

  participants.forEach(p => {
    if (p.shares === 0.5) {
      halfQueue.push(p);
    } else {
      const count = Math.round(p.shares);
      for (let s = 1; s <= count; s++) {
        slots.push(count > 1 ? `${p.name} (Share #${s})` : p.name);
      }
    }
  });

  for (let i = 0; i < halfQueue.length; i += 2) {
    const first = halfQueue[i];
    const second = halfQueue[i + 1];
    slots.push(second ? `${first.name} + ${second.name} (50/50 Split)` : `${first.name} (Half Share)`);
  }

  return slots;
}

function handleSaveCommittee() {
  const name = document.getElementById('bc-name').value.trim() || 'Monthly Committee';
  const amountPerShare = parseInt(document.getElementById('bc-amount').value, 10) || 0;
  const totalMonths = parseInt(document.getElementById('bc-months').value, 10) || 0;
  const payoutsPerMonth = parseInt(document.getElementById('bc-payouts-per-month').value, 10) || 1;
  const startMonth = document.getElementById('bc-start-month').value;
  const requiredShares = totalMonths * payoutsPerMonth;

  if (amountPerShare <= 0 || totalMonths < 1) {
    alert('Please enter a valid monthly share amount and duration.');
    return;
  }

  const rows = document.querySelectorAll('.p-builder-row');
  const participants = [];
  let totalShares = 0;

  rows.forEach((row, idx) => {
    const pName = row.querySelector('.p-name').value.trim() || `Member ${idx + 1}`;
    const pPhone = row.querySelector('.p-phone').value.trim().replace(/[^0-9]/g, '');
    const shares = parseFloat(row.querySelector('.p-shares').value) || 1;
    const pid = row.dataset.pid || `p_${Date.now()}_${idx}`;
    totalShares += shares;

    participants.push({
      id: pid,
      name: pName,
      phone: pPhone,
      shares: shares
    });
  });

  if (Math.abs(totalShares - requiredShares) > 0.001) {
    alert(`Total assigned shares (${totalShares}) must equal ${requiredShares} (${totalMonths} months × ${payoutsPerMonth} payout/month). Two 0.5 half-shares equal 1 full share.`);
    return;
  }

  const expandedSlots = buildExpandedPayoutSlots(participants);

  if (editingBcId) {
    const existingBc = appState.committees.find(c => c.id === editingBcId);
    if (!existingBc) return;

    const updatedSchedule = [];
    for (let m = 0; m < totalMonths; m++) {
      const oldMonth = existingBc.schedule[m];
      const payments = {};
      participants.forEach(p => {
        payments[p.id] = oldMonth && oldMonth.payments ? !!oldMonth.payments[p.id] : false;
      });

      const defaultRecipients = [];
      for (let k = 0; k < payoutsPerMonth; k++) {
        defaultRecipients.push(expandedSlots[m * payoutsPerMonth + k] || `Slot #${m * payoutsPerMonth + k + 1}`);
      }

      const preservedRecipients =
        oldMonth && Array.isArray(oldMonth.recipients) && oldMonth.recipients.length === payoutsPerMonth
          ? oldMonth.recipients
          : defaultRecipients;

      updatedSchedule.push({
        monthNumber: m + 1,
        calendarLabel: addMonthsToYearMonth(startMonth, m),
        recipients: preservedRecipients,
        payoutDelivered: oldMonth ? !!oldMonth.payoutDelivered : false,
        payments: payments
      });
    }

    existingBc.name = name;
    existingBc.amountPerShare = amountPerShare;
    existingBc.totalMonths = totalMonths;
    existingBc.payoutsPerMonth = payoutsPerMonth;
    existingBc.startMonth = startMonth;
    existingBc.participants = participants;
    existingBc.schedule = updatedSchedule;

    saveState();
    document.getElementById('modal-create').classList.add('hidden');
    activeMonthIndex = Math.min(activeMonthIndex, totalMonths - 1);
    renderCommitteeDetail();
    return;
  }

  // Creating Brand New or Ongoing BC
  let completedMonths = 0;
  if (setupBcType === 'ongoing') {
    const currYm = document.getElementById('bc-current-calendar-month').value;
    completedMonths = Math.min(calculateCalendarDiffMonths(startMonth, currYm), totalMonths - 1);
  }

  const schedule = [];
  for (let m = 0; m < totalMonths; m++) {
    const isPastMonth = m < completedMonths;
    const payments = {};
    participants.forEach(p => {
      payments[p.id] = isPastMonth;
    });

    const monthRecipients = [];
    for (let k = 0; k < payoutsPerMonth; k++) {
      monthRecipients.push(expandedSlots[m * payoutsPerMonth + k] || `Slot #${m * payoutsPerMonth + k + 1}`);
    }

    schedule.push({
      monthNumber: m + 1,
      calendarLabel: addMonthsToYearMonth(startMonth, m),
      recipients: monthRecipients,
      payoutDelivered: isPastMonth,
      payments: payments
    });
  }

  const newBc = {
    id: `bc_${Date.now()}`,
    name,
    amountPerShare,
    totalMonths,
    payoutsPerMonth,
    startMonth,
    participants,
    schedule
  };

  appState.committees.unshift(newBc);
  saveState();
  document.getElementById('modal-create').classList.add('hidden');
  openCommitteeDetail(newBc.id, completedMonths);
}

// ==========================================
// Committee Detail, Manual Recipient Switch & Ledger
// ==========================================
function openCommitteeDetail(bcId, initialMonthIdx = null) {
  activeBcId = bcId;
  const bc = getActiveBc();
  if (!bc) return;

  if (initialMonthIdx !== null) {
    activeMonthIndex = initialMonthIdx;
  } else {
    const firstPending = bc.schedule.findIndex(s => !s.payoutDelivered);
    activeMonthIndex = firstPending !== -1 ? firstPending : 0;
  }

  switchView('view-detail');
  renderCommitteeDetail();
}

function getAllSelectableRecipientOptions(bc) {
  const options = new Set();
  bc.participants.forEach(p => {
    if (p.shares === 0.5) {
      options.add(`${p.name} (Half Share)`);
    } else if (p.shares > 1) {
      for (let s = 1; s <= Math.round(p.shares); s++) {
        options.add(`${p.name} (Share #${s})`);
      }
    } else {
      options.add(p.name);
    }
  });
  buildExpandedPayoutSlots(bc.participants).forEach(label => options.add(label));
  bc.schedule.forEach(m => (m.recipients || []).forEach(r => options.add(r)));
  return Array.from(options);
}

function renderCommitteeDetail() {
  const bc = getActiveBc();
  if (!bc) return;

  const payoutsPerMonth = bc.payoutsPerMonth || 1;
  const singlePayout = bc.amountPerShare * bc.totalMonths;
  const monthlyPool = singlePayout * payoutsPerMonth;
  const endMonthLabel = addMonthsToYearMonth(bc.startMonth, bc.totalMonths - 1);
  const monthObj = bc.schedule[activeMonthIndex];

  document.getElementById('detail-title').textContent = bc.name;
  document.getElementById('detail-date-range').textContent =
    `${formatYearMonth(bc.startMonth)} → ${endMonthLabel} (${bc.totalMonths} Months • ${payoutsPerMonth} Payout/Mo)`;
  document.getElementById('detail-per-share').textContent = `PKR ${bc.amountPerShare.toLocaleString()}`;
  document.getElementById('detail-single-payout').textContent = `PKR ${singlePayout.toLocaleString()}`;
  document.getElementById('detail-total-pot').textContent = `PKR ${monthlyPool.toLocaleString()}`;

  const completedMonths = bc.schedule.filter(s => s.payoutDelivered).length;
  document.getElementById('detail-status-badge').textContent =
    completedMonths === bc.totalMonths ? 'Completed' : `${completedMonths} of ${bc.totalMonths} Months Paid Out`;

  const jumpSelect = document.getElementById('month-jump-select');
  jumpSelect.innerHTML = bc.schedule.map((s, idx) =>
    `<option value="${idx}" ${idx === activeMonthIndex ? 'selected' : ''}>${s.calendarLabel}</option>`
  ).join('');

  document.getElementById('current-month-label').textContent = `Month ${monthObj.monthNumber} of ${bc.totalMonths}`;
  document.getElementById('chk-payout-delivered').checked = monthObj.payoutDelivered;

  // Render Editable Recipient Dropdowns for this Month
  document.getElementById('recipient-tag-label').textContent =
    payoutsPerMonth > 1
      ? `Month Recipients (${payoutsPerMonth} × PKR ${singlePayout.toLocaleString()})`
      : `Month Payout Recipient (PKR ${singlePayout.toLocaleString()})`;

  const selectableNames = getAllSelectableRecipientOptions(bc);
  const recipientsContainer = document.getElementById('month-recipients-list');
  recipientsContainer.innerHTML = (monthObj.recipients || []).map((recName, slotIdx) => {
    const optsHtml = selectableNames.map(opt =>
      `<option value="${escapeHtml(opt)}" ${opt === recName ? 'selected' : ''}>${escapeHtml(opt)}</option>`
    ).join('');

    return `
      <div class="recipient-slot-row">
        <span class="recipient-slot-label">Payout #${slotIdx + 1}:</span>
        <select class="recipient-select-inline" onchange="changeMonthRecipient(${slotIdx}, this.value)">
          ${optsHtml}
        </select>
      </div>
    `;
  }).join('');

  // Collection Calculation
  let collectedAmount = 0;
  bc.participants.forEach(p => {
    if (monthObj.payments[p.id]) {
      collectedAmount += Math.round(bc.amountPerShare * p.shares);
    }
  });

  const remainingAmount = monthlyPool - collectedAmount;
  const pct = Math.min(100, Math.round((collectedAmount / monthlyPool) * 100));

  document.getElementById('collection-fraction').textContent =
    `PKR ${collectedAmount.toLocaleString()} / PKR ${monthlyPool.toLocaleString()}`;
  document.getElementById('collection-progress-bar').style.width = `${pct}%`;
  document.getElementById('collection-remaining-text').textContent =
    remainingAmount === 0
      ? '100% collected! Ready to disburse payout(s).'
      : `PKR ${remainingAmount.toLocaleString()} pending from unpaid members`;

  renderUnpaidReminderHub(bc, monthObj);

  const checklistEl = document.getElementById('checklist-container');
  checklistEl.innerHTML = bc.participants.map(p => {
    const isPaid = !!monthObj.payments[p.id];
    const memberDue = Math.round(bc.amountPerShare * p.shares);
    const shareTag = p.shares === 0.5
      ? `<span class="share-badge half">0.5 Half-Share (50%)</span>`
      : (p.shares > 1 ? `<span class="share-badge">${p.shares}x Shares</span>` : '');

    return `
      <div class="member-row ${isPaid ? 'paid' : ''}">
        <div class="member-left">
          <input type="checkbox" class="pay-checkbox" ${isPaid ? 'checked' : ''}
            onchange="toggleMemberPayment('${p.id}', this.checked)" />
          <div>
            <div class="member-name">
              ${escapeHtml(p.name)}
              ${shareTag}
            </div>
            <div class="member-meta">${isPaid ? 'Paid & Verified' : 'Pending Payment'}</div>
          </div>
        </div>
        <div class="member-right">
          <span class="member-due">PKR ${memberDue.toLocaleString()}</span>
        </div>
      </div>
    `;
  }).join('');
}

function changeMonthRecipient(slotIndex, newRecipientName) {
  const bc = getActiveBc();
  if (!bc) return;
  bc.schedule[activeMonthIndex].recipients[slotIndex] = newRecipientName;
  saveState();
}

// ==========================================
// Full Payout Schedule Editor Modal
// ==========================================
function openScheduleEditorModal() {
  const bc = getActiveBc();
  if (!bc) return;
  const selectableNames = getAllSelectableRecipientOptions(bc);
  const listEl = document.getElementById('full-schedule-editor-list');

  listEl.innerHTML = bc.schedule.map((mObj, mIdx) => {
    const slotDropdowns = (mObj.recipients || []).map((recName, sIdx) => {
      const opts = selectableNames.map(opt =>
        `<option value="${escapeHtml(opt)}" ${opt === recName ? 'selected' : ''}>${escapeHtml(opt)}</option>`
      ).join('');
      return `
        <div class="recipient-slot-row" style="margin-top:6px;">
          <span class="recipient-slot-label">Payout #${sIdx + 1}:</span>
          <select class="recipient-select-inline sched-bulk-select" data-midx="${mIdx}" data-sidx="${sIdx}">
            ${opts}
          </select>
        </div>
      `;
    }).join('');

    return `
      <div class="sched-edit-card">
        <div class="sched-edit-title">Month ${mObj.monthNumber} — ${mObj.calendarLabel}</div>
        ${slotDropdowns}
      </div>
    `;
  }).join('');

  document.getElementById('modal-schedule').classList.remove('hidden');
}

function saveScheduleEditorChanges() {
  const bc = getActiveBc();
  if (!bc) return;
  document.querySelectorAll('.sched-bulk-select').forEach(sel => {
    const mIdx = parseInt(sel.dataset.midx, 10);
    const sIdx = parseInt(sel.dataset.sidx, 10);
    bc.schedule[mIdx].recipients[sIdx] = sel.value;
  });
  saveState();
  document.getElementById('modal-schedule').classList.add('hidden');
  renderCommitteeDetail();
}

// ==========================================
// Selective WhatsApp Reminders (Live Today's Date)
// ==========================================
function renderUnpaidReminderHub(bc, monthObj) {
  const unpaidMembers = bc.participants.filter(p => !monthObj.payments[p.id]);
  const listEl = document.getElementById('unpaid-tick-list');
  const sendBtn = document.getElementById('btn-send-selected-wa');
  const summaryLabel = document.getElementById('unpaid-summary-label');

  if (unpaidMembers.length === 0) {
    summaryLabel.textContent = 'All members have paid for this month!';
    listEl.innerHTML = '';
    sendBtn.disabled = true;
    sendBtn.textContent = 'All Contributions Settled';
    return;
  }

  summaryLabel.textContent = `${unpaidMembers.length} member(s) pending — tick who should receive a reminder:`;
  listEl.innerHTML = unpaidMembers.map(m => {
    const due = Math.round(bc.amountPerShare * m.shares);
    return `
      <label class="unpaid-tick-item">
        <div class="unpaid-tick-left">
          <input type="checkbox" class="wa-select-chk" value="${m.id}" checked onchange="updateSelectedWaCount()" />
          <span><strong>${escapeHtml(m.name)}</strong> ${m.phone ? '' : '<em class="hint-text">(no number)</em>'}</span>
        </div>
        <strong>PKR ${due.toLocaleString()}</strong>
      </label>
    `;
  }).join('');

  updateSelectedWaCount();
}

function updateSelectedWaCount() {
  const checkedCount = document.querySelectorAll('.wa-select-chk:checked').length;
  const sendBtn = document.getElementById('btn-send-selected-wa');
  sendBtn.disabled = checkedCount === 0;
  sendBtn.textContent = `Send WhatsApp Reminder to Selected (${checkedCount})`;
}

function toggleMemberPayment(participantId, isChecked) {
  const bc = getActiveBc();
  if (!bc) return;
  bc.schedule[activeMonthIndex].payments[participantId] = isChecked;
  saveState();
  renderCommitteeDetail();
}

function sendSelectedWhatsAppReminders() {
  const bc = getActiveBc();
  if (!bc) return;
  const monthObj = bc.schedule[activeMonthIndex];

  const selectedIds = Array.from(document.querySelectorAll('.wa-select-chk:checked')).map(cb => cb.value);
  const selectedMembers = bc.participants.filter(p => selectedIds.includes(p.id));
  if (selectedMembers.length === 0) return;

  const todayStr = new Date().toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });

  if (selectedMembers.length === 1) {
    const m = selectedMembers[0];
    const due = Math.round(bc.amountPerShare * m.shares);
    const msg = buildPoliteWhatsAppMessage(m.name, bc.name, monthObj.calendarLabel, due, m.shares, todayStr);
    const url = m.phone
      ? `https://wa.me/${m.phone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
    return;
  }

  const membersWithPhone = selectedMembers.filter(m => m.phone);
  if (membersWithPhone.length > 0) {
    membersWithPhone.forEach((m, index) => {
      const due = Math.round(bc.amountPerShare * m.shares);
      const msg = buildPoliteWhatsAppMessage(m.name, bc.name, monthObj.calendarLabel, due, m.shares, todayStr);
      setTimeout(() => {
        window.open(`https://wa.me/${m.phone}?text=${encodeURIComponent(msg)}`, '_blank');
      }, index * 450);
    });
  } else {
    const lines = selectedMembers.map(m => {
      const due = Math.round(bc.amountPerShare * m.shares);
      return `• ${m.name}: *PKR ${due.toLocaleString()}*`;
    }).join('\n');

    const groupMsg = `Assalam-o-Alaikum everyone,\nDate: ${todayStr}\n\nHope you are doing well. This is a polite reminder regarding your monthly contribution for *${bc.name}* (${monthObj.calendarLabel}).\n\n*Pending Contributions:*\n${lines}\n\nKindly transfer your share at your convenience so we can settle this month's payout smoothly. JazakAllah & thank you!`;
    window.open(`https://wa.me/?text=${encodeURIComponent(groupMsg)}`, '_blank');
  }
}

function buildPoliteWhatsAppMessage(memberName, bcName, monthLabel, amount, shares, todayStr) {
  const shareText = shares === 0.5 ? '0.5 Share (Half-Share Split)' : `${shares} Share(s)`;
  return `Assalam-o-Alaikum *${memberName}*,\nDate: ${todayStr}\n\nHope you are doing well. This is a polite reminder regarding your *${bcName}* committee contribution for *${monthLabel}*.\n\n• *Committee:* ${bcName}\n• *Month:* ${monthLabel}\n• *Allocation:* ${shareText}\n• *Contribution Due:* *PKR ${amount.toLocaleString()}*\n\nWhenever convenient, please transfer your share and share the confirmation receipt. Thank you so much for your cooperation!`;
}

// ==========================================
// Smart Planner (Supports Multi-Payout & 0.5 Half Shares)
// ==========================================
function runSmartPlanner() {
  const mode = document.getElementById('planner-mode').value;
  const resultsEl = document.getElementById('planner-results');
  let cardsHtml = '';

  if (mode === 'known_installment') {
    const inst = parseInt(document.getElementById('plan-inst-amount').value, 10) || 0;
    const totalSlots = parseInt(document.getElementById('plan-inst-slots').value, 10) || 0;
    const payoutsPerMonth = parseInt(document.getElementById('plan-inst-payouts').value, 10) || 1;
    const myShares = parseFloat(document.getElementById('plan-inst-myshares').value) || 1;

    const months = Math.max(1, Math.round(totalSlots / payoutsPerMonth));
    const singlePayout = inst * months;
    const monthlyCollection = singlePayout * payoutsPerMonth;
    const myMonthly = Math.round(inst * myShares);
    const myReturn = Math.round(singlePayout * myShares);

    cardsHtml = `
      <div class="plan-suggestion-card">
        <h4>${months}-Month Plan (${payoutsPerMonth} Payout${payoutsPerMonth > 1 ? 's' : ''}/Month)</h4>
        <p>Total Shares: <strong>${totalSlots}</strong> • Monthly Pool Collected: <strong>PKR ${monthlyCollection.toLocaleString()}</strong> • Each Winner Receives: <strong>PKR ${singlePayout.toLocaleString()}</strong>.</p>
        <p>With <strong>${myShares} share</strong>, you pay <strong>PKR ${myMonthly.toLocaleString()}/month</strong> and receive <strong>PKR ${myReturn.toLocaleString()}</strong>.</p>
        <button class="btn-primary btn-sm" onclick="applySuggestedPlan(${inst}, ${months}, ${payoutsPerMonth})">Use This Plan</button>
      </div>
    `;
  } else if (mode === 'known_target') {
    const target = parseInt(document.getElementById('plan-targ-amount').value, 10) || 0;
    const months = parseInt(document.getElementById('plan-targ-months').value, 10) || 10;
    const exactShare = Math.ceil(target / months);

    cardsHtml = `
      <div class="plan-suggestion-card">
        <h4>1 Payout/Month: ${months} Slots × PKR ${exactShare.toLocaleString()}</h4>
        <p>Collects <strong>PKR ${target.toLocaleString()}/month</strong> for 1 winner each month.</p>
        <button class="btn-primary btn-sm" onclick="applySuggestedPlan(${exactShare}, ${months}, 1)">Use 1-Payout Plan</button>
      </div>
      <div class="plan-suggestion-card">
        <h4>2 Payouts/Month: ${months * 2} Slots × PKR ${exactShare.toLocaleString()}</h4>
        <p>Collects <strong>PKR ${(target * 2).toLocaleString()}/month</strong> so <strong>2 members receive PKR ${target.toLocaleString()} each</strong> every month over ${months} months.</p>
        <button class="btn-secondary btn-sm" onclick="applySuggestedPlan(${exactShare}, ${months}, 2)">Use 2-Payout Plan</button>
      </div>
    `;
  } else if (mode === 'known_budget') {
    const budget = parseInt(document.getElementById('plan-budg-monthly').value, 10) || 0;
    const target = parseInt(document.getElementById('plan-budg-target').value, 10) || 0;
    const neededMonths = Math.max(2, Math.round(target / budget));
    const exactPot = budget * neededMonths;

    cardsHtml = `
      <div class="plan-suggestion-card">
        <h4>Standard 1 Share @ PKR ${budget.toLocaleString()}/month</h4>
        <p>Run for <strong>${neededMonths} months</strong>. You pay <strong>PKR ${budget.toLocaleString()}/month</strong> and receive <strong>PKR ${exactPot.toLocaleString()}</strong>.</p>
        <button class="btn-primary btn-sm" onclick="applySuggestedPlan(${budget}, ${neededMonths}, 1)">Use 1-Share Plan</button>
      </div>
      <div class="plan-suggestion-card">
        <h4>0.5 Half-Share Split in a PKR ${(budget * 2).toLocaleString()} BC</h4>
        <p>Join a <strong>${neededMonths}-month</strong> BC where 1 full share is <strong>PKR ${(budget * 2).toLocaleString()}</strong>. You take <strong>0.5 Share</strong> (PKR ${budget.toLocaleString()}/month) and receive <strong>PKR ${exactPot.toLocaleString()}</strong>.</p>
        <button class="btn-secondary btn-sm" onclick="applySuggestedPlan(${budget * 2}, ${neededMonths}, 1)">Use Half-Share Plan</button>
      </div>
    `;
  }

  resultsEl.innerHTML = cardsHtml;
}

function applySuggestedPlan(amount, months, payoutsPerMonth = 1) {
  openCreateOrEditModal(null, { amount, months, payoutsPerMonth });
}

// ==========================================
// Utilities
// ==========================================
function formatYearMonth(ym) {
  if (!ym) return '';
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

function addMonthsToYearMonth(ym, offset) {
  if (!ym) return '';
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + offset, 1);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
