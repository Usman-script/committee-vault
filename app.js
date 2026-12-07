// ==========================================
// CommitteeVault v2.0 — Core Application Logic
// ==========================================

const STORAGE_KEY = 'committee_vault_v2';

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
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      appState = {
        profile: parsed.profile || { name: '', pin: '', onboarded: false },
        committees: parsed.committees || []
      };
    } catch (e) {
      console.error('State load error', e);
    }
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

function setDefaultCalendarInputs() {
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  document.getElementById('bc-start-month').value = ym;
  document.getElementById('bc-current-calendar-month').value = ym;
  document.getElementById('header-date').textContent = now.toLocaleDateString('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

// ==========================================
// Welcome Screen, User Profile & PIN Security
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
  // Onboarding Complete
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

  // PIN Unlock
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

  // Lock Now Button
  document.getElementById('btn-lock-now').addEventListener('click', () => {
    initWelcomeOrLockScreen();
  });

  // Bottom Navigation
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

  // Create Modal Triggers
  document.getElementById('btn-open-create').addEventListener('click', () => openCreateModal());
  document.getElementById('btn-close-create').addEventListener('click', () => {
    document.getElementById('modal-create').classList.add('hidden');
  });

  // New vs Ongoing Calendar Switcher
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

  // Calendar & Amount Live Listeners
  document.getElementById('bc-amount').addEventListener('input', updateSetupPreview);
  document.getElementById('bc-months').addEventListener('input', updateSetupPreview);
  document.getElementById('bc-start-month').addEventListener('change', updateSetupPreview);
  document.getElementById('bc-current-calendar-month').addEventListener('change', updateSetupPreview);
  document.getElementById('btn-add-participant').addEventListener('click', () => addParticipantRow());
  document.getElementById('btn-save-bc').addEventListener('click', handleSaveCommittee);

  // Month Navigation & Dropdown Jump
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

  // Payout Delivered Toggle
  document.getElementById('chk-payout-delivered').addEventListener('change', (e) => {
    const bc = getActiveBc();
    if (!bc) return;
    bc.schedule[activeMonthIndex].payoutDelivered = e.target.checked;
    saveState();
    renderCommitteeDetail();
  });

  // Delete BC
  document.getElementById('btn-delete-bc').addEventListener('click', () => {
    if (!confirm('Delete this committee permanently?')) return;
    appState.committees = appState.committees.filter(c => c.id !== activeBcId);
    saveState();
    switchView('view-dashboard');
    renderDashboard();
  });

  // Selective WhatsApp Reminder Button
  document.getElementById('btn-send-selected-wa').addEventListener('click', sendSelectedWhatsAppReminders);

  // Smart Planner
  document.getElementById('planner-mode').addEventListener('change', (e) => {
    const val = e.target.value;
    document.getElementById('planner-inputs-installment').classList.toggle('hidden', val !== 'known_installment');
    document.getElementById('planner-inputs-target').classList.toggle('hidden', val !== 'known_target');
    document.getElementById('planner-inputs-budget').classList.toggle('hidden', val !== 'known_budget');
  });
  document.getElementById('btn-calculate-plan').addEventListener('click', runSmartPlanner);

  // Profile, Security & Backup Modal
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
        appState.committees = parsed.committees;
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
    totalMonthlyAll += bc.amountPerShare * bc.totalMonths;
  });
  commitEl.textContent = `PKR ${totalMonthlyAll.toLocaleString()}`;

  if (appState.committees.length === 0) {
    listEl.innerHTML = `
      <div class="card-surface" style="text-align:center; padding:32px 16px;">
        <h3 style="margin-bottom:6px;">No Committees Yet</h3>
        <p class="hint-text" style="margin-bottom:16px;">Tap "+ New BC" to start a fresh committee or pick start/current calendar months for an ongoing BC.</p>
        <button class="btn-primary" onclick="openCreateModal()">+ Setup First Committee</button>
      </div>
    `;
    return;
  }

  listEl.innerHTML = appState.committees.map(bc => {
    const totalPot = bc.amountPerShare * bc.totalMonths;
    const completedCount = bc.schedule.filter(s => s.payoutDelivered).length;
    const nextSlot = bc.schedule.find(s => !s.payoutDelivered) || bc.schedule[bc.totalMonths - 1];

    return `
      <div class="bc-card" onclick="openCommitteeDetail('${bc.id}')">
        <div class="bc-card-top">
          <div>
            <div class="bc-card-title">${escapeHtml(bc.name)}</div>
            <span class="hint-text">${bc.participants.length} Members • ${bc.totalMonths} Slots</span>
          </div>
          <span class="badge-pill ${completedCount > 0 ? 'badge-ongoing' : ''}">
            ${completedCount}/${bc.totalMonths} Months Done
          </span>
        </div>
        <div class="bc-card-stats">
          <div>
            <span>1 Full Share</span>
            <strong>PKR ${bc.amountPerShare.toLocaleString()}</strong>
          </div>
          <div>
            <span>Monthly Pool</span>
            <strong>PKR ${totalPot.toLocaleString()}</strong>
          </div>
          <div>
            <span>Next Payout</span>
            <strong>${escapeHtml(nextSlot.recipientName)}</strong>
          </div>
        </div>
        <div class="bc-card-footer">
          <span>Started: ${formatYearMonth(bc.startMonth)}</span>
          <span style="color:var(--sage-primary); font-weight:600;">Open Ledger →</span>
        </div>
      </div>
    `;
  }).join('');
}

// ==========================================
// Committee Creation (Calendar Auto-Diff + 0.5 Half Shares)
// ==========================================
function openCreateModal(prefill = null) {
  document.getElementById('modal-create').classList.remove('hidden');
  const builder = document.getElementById('participant-builder-list');
  builder.innerHTML = '';

  if (prefill) {
    document.getElementById('bc-amount').value = prefill.amount;
    document.getElementById('bc-months').value = prefill.months;
  }

  const organizerName = appState.profile.name || 'You (Organizer)';
  addParticipantRow(organizerName, '', 1);
  addParticipantRow('Member 2', '', 1);
  addParticipantRow('Member 3', '', 1);
  updateSetupPreview();
}

function addParticipantRow(name = '', phone = '', shares = 1) {
  const builder = document.getElementById('participant-builder-list');
  const row = document.createElement('div');
  row.className = 'p-builder-row';
  row.innerHTML = `
    <input type="text" class="p-name" placeholder="Name" value="${escapeHtml(name)}" />
    <input type="tel" class="p-phone" placeholder="923001234567" value="${escapeHtml(phone)}" />
    <select class="p-shares" title="Share Allocation">
      <option value="0.5" ${shares === 0.5 ? 'selected' : ''}>0.5 Share (Half)</option>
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
  const totalMonths = parseInt(document.getElementById('bc-months').value, 10) || 0;
  document.getElementById('setup-pot-preview').textContent = `PKR ${(amount * totalMonths).toLocaleString()}`;

  if (setupBcType === 'ongoing') {
    const startYm = document.getElementById('bc-start-month').value;
    const currYm = document.getElementById('bc-current-calendar-month').value;
    const diff = Math.min(calculateCalendarDiffMonths(startYm, currYm), Math.max(0, totalMonths - 1));
    document.getElementById('auto-calc-months-note').innerHTML =
      `Calendar detected: <strong>${diff} month(s)</strong> completed (${formatYearMonth(startYm)} → ${formatYearMonth(currYm)}).`;
  }

  let assignedSlots = 0;
  document.querySelectorAll('.p-shares').forEach(sel => {
    assignedSlots += parseFloat(sel.value) || 0;
  });

  const counterEl = document.getElementById('slot-counter-bar');
  const isExact = Math.abs(assignedSlots - totalMonths) < 0.001;
  counterEl.innerHTML = `Assigned Slots: <strong style="color:${isExact ? 'var(--sage-primary)' : 'var(--terracotta)'}">${assignedSlots}</strong> / <strong>${totalMonths}</strong>`;
}

function handleSaveCommittee() {
  const name = document.getElementById('bc-name').value.trim() || 'Monthly Committee';
  const amountPerShare = parseInt(document.getElementById('bc-amount').value, 10) || 0;
  const totalMonths = parseInt(document.getElementById('bc-months').value, 10) || 0;
  const startMonth = document.getElementById('bc-start-month').value;

  let completedMonths = 0;
  if (setupBcType === 'ongoing') {
    const currYm = document.getElementById('bc-current-calendar-month').value;
    completedMonths = Math.min(calculateCalendarDiffMonths(startMonth, currYm), totalMonths - 1);
  }

  if (amountPerShare <= 0 || totalMonths < 2) {
    alert('Please enter a valid monthly share amount and at least 2 months.');
    return;
  }

  const rows = document.querySelectorAll('.p-builder-row');
  const participants = [];
  let totalShares = 0;

  rows.forEach((row, idx) => {
    const pName = row.querySelector('.p-name').value.trim() || `Member ${idx + 1}`;
    const pPhone = row.querySelector('.p-phone').value.trim().replace(/[^0-9]/g, '');
    const shares = parseFloat(row.querySelector('.p-shares').value) || 1;
    totalShares += shares;

    participants.push({
      id: `p_${Date.now()}_${idx}`,
      name: pName,
      phone: pPhone,
      shares: shares
    });
  });

  if (Math.abs(totalShares - totalMonths) > 0.001) {
    alert(`Total assigned shares (${totalShares}) must equal total months (${totalMonths}). Note: Two 0.5 half-shares equal 1 full slot.`);
    return;
  }

  // Pair 0.5 half-shares into combined payout slots, and expand full shares
  const expandedSlots = [];
  const halfSharesQueue = [];

  participants.forEach(p => {
    if (p.shares === 0.5) {
      halfSharesQueue.push(p);
    } else {
      const count = Math.round(p.shares);
      for (let s = 1; s <= count; s++) {
        expandedSlots.push({
          recipientName: count > 1 ? `${p.name} (Share #${s})` : p.name
        });
      }
    }
  });

  for (let i = 0; i < halfSharesQueue.length; i += 2) {
    const first = halfSharesQueue[i];
    const second = halfSharesQueue[i + 1];
    expandedSlots.push({
      recipientName: second ? `${first.name} + ${second.name} (50/50 Split)` : `${first.name} (Half Share)`
    });
  }

  const schedule = [];
  for (let m = 0; m < totalMonths; m++) {
    const isPastMonth = m < completedMonths;
    const payments = {};
    participants.forEach(p => {
      payments[p.id] = isPastMonth;
    });

    schedule.push({
      monthNumber: m + 1,
      calendarLabel: addMonthsToYearMonth(startMonth, m),
      recipientName: expandedSlots[m] ? expandedSlots[m].recipientName : `Slot #${m + 1}`,
      payoutDelivered: isPastMonth,
      payments: payments
    });
  }

  const newBc = {
    id: `bc_${Date.now()}`,
    name,
    amountPerShare,
    totalMonths,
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
// Committee Detail & Selective WhatsApp Hub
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

function renderCommitteeDetail() {
  const bc = getActiveBc();
  if (!bc) return;

  const totalPot = bc.amountPerShare * bc.totalMonths;
  const monthObj = bc.schedule[activeMonthIndex];

  document.getElementById('detail-title').textContent = bc.name;
  document.getElementById('detail-per-share').textContent = `PKR ${bc.amountPerShare.toLocaleString()}`;
  document.getElementById('detail-total-pot').textContent = `PKR ${totalPot.toLocaleString()}`;
  document.getElementById('detail-duration').textContent = `${bc.totalMonths} Months`;

  const completedMonths = bc.schedule.filter(s => s.payoutDelivered).length;
  document.getElementById('detail-status-badge').textContent =
    completedMonths === bc.totalMonths ? 'Completed' : `${completedMonths} of ${bc.totalMonths} Paid Out`;

  // Populate Month & Year Jump Dropdown
  const jumpSelect = document.getElementById('month-jump-select');
  jumpSelect.innerHTML = bc.schedule.map((s, idx) =>
    `<option value="${idx}" ${idx === activeMonthIndex ? 'selected' : ''}>${s.calendarLabel}</option>`
  ).join('');

  document.getElementById('current-month-label').textContent = `Month ${monthObj.monthNumber} of ${bc.totalMonths}`;

  // Recipient Card
  document.getElementById('month-recipient-name').textContent = monthObj.recipientName;
  document.getElementById('month-recipient-meta').textContent =
    `Slot #${monthObj.monthNumber} • Pool: PKR ${totalPot.toLocaleString()}`;
  document.getElementById('chk-payout-delivered').checked = monthObj.payoutDelivered;

  // Collection Calculation
  let collectedAmount = 0;
  bc.participants.forEach(p => {
    if (monthObj.payments[p.id]) {
      collectedAmount += Math.round(bc.amountPerShare * p.shares);
    }
  });

  const remainingAmount = totalPot - collectedAmount;
  const pct = Math.min(100, Math.round((collectedAmount / totalPot) * 100));

  document.getElementById('collection-fraction').textContent =
    `PKR ${collectedAmount.toLocaleString()} / PKR ${totalPot.toLocaleString()}`;
  document.getElementById('collection-progress-bar').style.width = `${pct}%`;
  document.getElementById('collection-remaining-text').textContent =
    remainingAmount === 0
      ? '100% collected! Ready to disburse payout.'
      : `PKR ${remainingAmount.toLocaleString()} pending from unpaid members`;

  // Render Selective WhatsApp Unpaid Tick List
  renderUnpaidReminderHub(bc, monthObj);

  // Render All Member Contributions Checklist
  const checklistEl = document.getElementById('checklist-container');
  checklistEl.innerHTML = bc.participants.map(p => {
    const isPaid = !!monthObj.payments[p.id];
    const memberDue = Math.round(bc.amountPerShare * p.shares);
    const shareTag = p.shares === 0.5
      ? `<span class="share-badge half">0.5 Half-Share</span>`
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

// ==========================================
// Polite & Secure WhatsApp Reminder Generator
// ==========================================
function sendSelectedWhatsAppReminders() {
  const bc = getActiveBc();
  if (!bc) return;
  const monthObj = bc.schedule[activeMonthIndex];
  const tone = document.getElementById('reminder-tone-select').value;

  const selectedIds = Array.from(document.querySelectorAll('.wa-select-chk:checked')).map(cb => cb.value);
  const selectedMembers = bc.participants.filter(p => selectedIds.includes(p.id));

  if (selectedMembers.length === 0) return;

  const todayStr = new Date().toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });

  // If 1 member is selected, open direct individual chat with their personalized greeting & amount
  if (selectedMembers.length === 1) {
    const m = selectedMembers[0];
    const due = Math.round(bc.amountPerShare * m.shares);
    const msg = buildPoliteWhatsAppMessage(m.name, bc.name, monthObj.calendarLabel, due, m.shares, todayStr, tone);
    const url = m.phone
      ? `https://wa.me/${m.phone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
    return;
  }

  // If multiple members are ticked, open individual WhatsApp tabs for members with phone numbers,
  // or build a polite group list if numbers are omitted
  const membersWithPhone = selectedMembers.filter(m => m.phone);
  if (membersWithPhone.length > 0) {
    membersWithPhone.forEach((m, index) => {
      const due = Math.round(bc.amountPerShare * m.shares);
      const msg = buildPoliteWhatsAppMessage(m.name, bc.name, monthObj.calendarLabel, due, m.shares, todayStr, tone);
      setTimeout(() => {
        window.open(`https://wa.me/${m.phone}?text=${encodeURIComponent(msg)}`, '_blank');
      }, index * 450);
    });
  } else {
    const lines = selectedMembers.map(m => {
      const due = Math.round(bc.amountPerShare * m.shares);
      return `• ${m.name}: *PKR ${due.toLocaleString()}*`;
    }).join('\n');

    const groupMsg = `Assalam-o-Alaikum everyone,\nDate: ${todayStr}\n\nHope you are doing well. This is a gentle reminder regarding your monthly contribution for *${bc.name}* (${monthObj.calendarLabel}).\n\n*Pending Contributions:*\n${lines}\n\nKindly share your contribution at your convenience so we can settle this month's payout smoothly. JazakAllah & thank you!`;
    window.open(`https://wa.me/?text=${encodeURIComponent(groupMsg)}`, '_blank');
  }
}

function buildPoliteWhatsAppMessage(memberName, bcName, monthLabel, amount, shares, todayStr, tone) {
  const opener = tone === '1st'
    ? `Assalam-o-Alaikum *${memberName}*,\nDate: ${todayStr}\n\nHope you are having a wonderful day! This is a friendly 1st-of-the-month reminder for your *${bcName}* committee contribution.`
    : `Assalam-o-Alaikum *${memberName}*,\nDate: ${todayStr}\n\nHope you are doing well. Just a gentle follow-up reminder regarding your *${bcName}* contribution for this month.`;

  const shareText = shares === 0.5 ? '0.5 Share (Half-Share Split)' : `${shares} Share(s)`;

  return `${opener}\n\n• *Committee:* ${bcName}\n• *Month:* ${monthLabel}\n• *Allocation:* ${shareText}\n• *Contribution Due:* *PKR ${amount.toLocaleString()}*\n\nWhenever convenient, please transfer your share and send a confirmation receipt. Thank you so much for your cooperation!`;
}

// ==========================================
// Smart Planner (Supports 0.5 Half Shares)
// ==========================================
function runSmartPlanner() {
  const mode = document.getElementById('planner-mode').value;
  const resultsEl = document.getElementById('planner-results');
  let cardsHtml = '';

  if (mode === 'known_installment') {
    const inst = parseInt(document.getElementById('plan-inst-amount').value, 10) || 0;
    const months = parseInt(document.getElementById('plan-inst-months').value, 10) || 0;
    const myShares = parseFloat(document.getElementById('plan-inst-myshares').value) || 1;

    const fullPot = inst * months;
    const myMonthly = Math.round(inst * myShares);
    const myTotalReturn = Math.round(fullPot * myShares);

    cardsHtml = `
      <div class="plan-suggestion-card">
        <h4>${months}-Month Plan (${myShares === 0.5 ? 'Half-Share Split' : myShares + ' Share'})</h4>
        <p>Full Share: <strong>PKR ${inst.toLocaleString()}/month</strong> • Full Monthly Pool: <strong>PKR ${fullPot.toLocaleString()}</strong>.</p>
        <p>With <strong>${myShares} share</strong>, you contribute <strong>PKR ${myMonthly.toLocaleString()}/month</strong> and receive <strong>PKR ${myTotalReturn.toLocaleString()}</strong> when your turn arrives.</p>
        <button class="btn-primary btn-sm" onclick="applySuggestedPlan(${inst}, ${months})">Use This Plan</button>
      </div>
    `;
  } else if (mode === 'known_target') {
    const target = parseInt(document.getElementById('plan-targ-amount').value, 10) || 0;
    const months = parseInt(document.getElementById('plan-targ-months').value, 10) || 10;
    const exactShare = Math.ceil(target / months);

    cardsHtml = `
      <div class="plan-suggestion-card">
        <h4>Full Share Option: ${months} Months × PKR ${exactShare.toLocaleString()}</h4>
        <p><strong>${months} members</strong> pay <strong>PKR ${exactShare.toLocaleString()}/month</strong> to receive <strong>PKR ${target.toLocaleString()}</strong>.</p>
        <button class="btn-primary btn-sm" onclick="applySuggestedPlan(${exactShare}, ${months})">Use Full-Share Plan</button>
      </div>
      <div class="plan-suggestion-card">
        <h4>Half-Share Split Option: 2 Members Share 1 Slot</h4>
        <p>Keep full share at <strong>PKR ${exactShare.toLocaleString()}</strong>, and let two members pay <strong>PKR ${Math.round(exactShare / 2).toLocaleString()}/month</strong> each to split the <strong>PKR ${target.toLocaleString()}</strong> payout 50/50.</p>
        <button class="btn-secondary btn-sm" onclick="applySuggestedPlan(${exactShare}, ${months})">Setup Split Plan</button>
      </div>
    `;
  } else if (mode === 'known_budget') {
    const budget = parseInt(document.getElementById('plan-budg-monthly').value, 10) || 0;
    const target = parseInt(document.getElementById('plan-budg-target').value, 10) || 0;
    const neededMonths = Math.max(2, Math.round(target / budget));
    const exactPot = budget * neededMonths;

    cardsHtml = `
      <div class="plan-suggestion-card">
        <h4>Option 1: Standard 1 Share @ PKR ${budget.toLocaleString()}/month</h4>
        <p>Run for <strong>${neededMonths} months</strong>. You pay <strong>PKR ${budget.toLocaleString()}/month</strong> and receive <strong>PKR ${exactPot.toLocaleString()}</strong>.</p>
        <button class="btn-primary btn-sm" onclick="applySuggestedPlan(${budget}, ${neededMonths})">Use 1-Share Plan</button>
      </div>
      <div class="plan-suggestion-card">
        <h4>Option 2: 0.5 Half-Share in a PKR ${(budget * 2).toLocaleString()} BC</h4>
        <p>Join a <strong>${neededMonths}-month</strong> committee where 1 full share is <strong>PKR ${(budget * 2).toLocaleString()}</strong> (pool PKR ${(exactPot * 2).toLocaleString()}). You take <strong>0.5 Share</strong>, paying <strong>PKR ${budget.toLocaleString()}/month</strong> and receiving <strong>PKR ${exactPot.toLocaleString()}</strong>.</p>
        <button class="btn-secondary btn-sm" onclick="applySuggestedPlan(${budget * 2}, ${neededMonths})">Use Half-Share Plan</button>
      </div>
    `;
  }

  resultsEl.innerHTML = cardsHtml;
}

function applySuggestedPlan(amount, months) {
  openCreateModal({ amount, months });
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
