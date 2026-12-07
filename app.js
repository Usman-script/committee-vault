// ==========================================
// CommitteeVault — Core Application Logic
// ==========================================

const STORAGE_KEY = 'committee_vault_v1';

let appState = {
  committees: []
};

let activeBcId = null;
let activeMonthIndex = 0; // 0-based index
let setupBcType = 'new';

// DOM Elements
const views = document.querySelectorAll('.view');
const navItems = document.querySelectorAll('.nav-item');

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
  loadState();
  setDefaultStartMonth();
  registerServiceWorker();
  bindEvents();
  renderDashboard();
});

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      appState = JSON.parse(saved);
    } catch (e) {
      console.error('Failed to parse saved state', e);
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

function setDefaultStartMonth() {
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  document.getElementById('bc-start-month').value = ym;
  document.getElementById('header-date').textContent = now.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric'
  });
}

// ==========================================
// Event Listeners
// ==========================================
function bindEvents() {
  // Bottom Tab Navigation
  navItems.forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.target;
      switchView(target);
      navItems.forEach(n => n.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  // Back to Dashboard
  document.getElementById('btn-back-dash').addEventListener('click', () => {
    switchView('view-dashboard');
    renderDashboard();
  });

  // Create BC Modal Triggers
  document.getElementById('btn-open-create').addEventListener('click', openCreateModal);
  document.getElementById('btn-close-create').addEventListener('click', () => {
    document.getElementById('modal-create').classList.add('hidden');
  });

  // New vs Ongoing Segmented Control
  document.querySelectorAll('.seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      setupBcType = btn.dataset.bcType;
      document.getElementById('ongoing-months-group').style.display =
        setupBcType === 'ongoing' ? 'block' : 'none';
    });
  });

  // Live Pot & Slot Calculation in Modal
  document.getElementById('bc-amount').addEventListener('input', updateSetupPreview);
  document.getElementById('bc-months').addEventListener('input', updateSetupPreview);
  document.getElementById('btn-add-participant').addEventListener('click', () => addParticipantRow());
  document.getElementById('btn-save-bc').addEventListener('click', handleSaveCommittee);

  // Month Navigation in Detail View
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

  // Payout Delivered Toggle
  document.getElementById('chk-payout-delivered').addEventListener('change', (e) => {
    const bc = getActiveBc();
    if (!bc) return;
    bc.schedule[activeMonthIndex].payoutDelivered = e.target.checked;
    saveState();
    renderCommitteeDetail();
  });

  // Delete Committee
  document.getElementById('btn-delete-bc').addEventListener('click', () => {
    if (!confirm('Delete this committee permanently?')) return;
    appState.committees = appState.committees.filter(c => c.id !== activeBcId);
    saveState();
    switchView('view-dashboard');
    renderDashboard();
  });

  // WhatsApp 1st & 5th Bulk Reminders
  document.getElementById('btn-remind-1st').addEventListener('click', () => sendWhatsAppReminder('1st'));
  document.getElementById('btn-remind-5th').addEventListener('click', () => sendWhatsAppReminder('5th'));

  // Smart Planner Mode Switcher & Calculator
  document.getElementById('planner-mode').addEventListener('change', (e) => {
    const val = e.target.value;
    document.getElementById('planner-inputs-installment').classList.toggle('hidden', val !== 'known_installment');
    document.getElementById('planner-inputs-target').classList.toggle('hidden', val !== 'known_target');
    document.getElementById('planner-inputs-budget').classList.toggle('hidden', val !== 'known_budget');
  });
  document.getElementById('btn-calculate-plan').addEventListener('click', runSmartPlanner);

  // Backup & Restore Modal
  document.getElementById('btn-backup').addEventListener('click', () => {
    document.getElementById('backup-code-area').value = JSON.stringify(appState);
    document.getElementById('modal-backup').classList.remove('hidden');
  });
  document.getElementById('btn-close-backup').addEventListener('click', () => {
    document.getElementById('modal-backup').classList.add('hidden');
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
        appState = parsed;
        saveState();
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
        <p class="hint-text" style="margin-bottom:16px;">Create a brand new BC or import an ongoing committee to track monthly payments and payouts.</p>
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
            <span class="hint-text">${bc.participants.length} Members • ${bc.totalMonths} Total Slots</span>
          </div>
          <span class="badge-pill ${completedCount > 0 ? 'badge-ongoing' : ''}">
            ${completedCount}/${bc.totalMonths} Months Done
          </span>
        </div>
        <div class="bc-card-stats">
          <div>
            <span>Per Share</span>
            <strong>PKR ${bc.amountPerShare.toLocaleString()}</strong>
          </div>
          <div>
            <span>Monthly Pot</span>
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
// Committee Creation & Ongoing Setup
// ==========================================
function openCreateModal(prefill = null) {
  document.getElementById('modal-create').classList.remove('hidden');
  const builder = document.getElementById('participant-builder-list');
  builder.innerHTML = '';

  if (prefill) {
    document.getElementById('bc-amount').value = prefill.amount;
    document.getElementById('bc-months').value = prefill.months;
  }

  // Add 3 starter rows
  addParticipantRow('You (Organizer)', '', 1);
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
    <select class="p-shares" title="Number of Shares">
      <option value="1" ${shares === 1 ? 'selected' : ''}>1 Share</option>
      <option value="2" ${shares === 2 ? 'selected' : ''}>2 Shares</option>
      <option value="3" ${shares === 3 ? 'selected' : ''}>3 Shares</option>
      <option value="4" ${shares === 4 ? 'selected' : ''}>4 Shares</option>
    </select>
    <button type="button" class="btn-remove-p" onclick="this.parentElement.remove(); updateSetupPreview();">×</button>
  `;
  row.querySelector('.p-shares').addEventListener('change', updateSetupPreview);
  builder.appendChild(row);
  updateSetupPreview();
}

function updateSetupPreview() {
  const amount = parseInt(document.getElementById('bc-amount').value) || 0;
  const totalMonths = parseInt(document.getElementById('bc-months').value) || 0;
  document.getElementById('setup-pot-preview').textContent = `PKR ${(amount * totalMonths).toLocaleString()}`;

  let assignedSlots = 0;
  document.querySelectorAll('.p-shares').forEach(sel => {
    assignedSlots += parseInt(sel.value) || 1;
  });

  const counterEl = document.getElementById('slot-counter-bar');
  counterEl.innerHTML = `Assigned Slots: <strong style="color:${assignedSlots === totalMonths ? 'var(--sage-primary)' : 'var(--terracotta)'}">${assignedSlots}</strong> / <strong>${totalMonths}</strong>`;
}

function handleSaveCommittee() {
  const name = document.getElementById('bc-name').value.trim() || 'Monthly Committee';
  const amountPerShare = parseInt(document.getElementById('bc-amount').value) || 0;
  const totalMonths = parseInt(document.getElementById('bc-months').value) || 0;
  const startMonth = document.getElementById('bc-start-month').value;
  const completedMonths = setupBcType === 'ongoing'
    ? Math.min(parseInt(document.getElementById('bc-completed-months').value) || 0, totalMonths - 1)
    : 0;

  if (amountPerShare <= 0 || totalMonths < 2) {
    alert('Please enter a valid monthly amount and at least 2 months.');
    return;
  }

  const rows = document.querySelectorAll('.p-builder-row');
  const participants = [];
  let totalShares = 0;

  rows.forEach((row, idx) => {
    const pName = row.querySelector('.p-name').value.trim() || `Member ${idx + 1}`;
    const pPhone = row.querySelector('.p-phone').value.trim().replace(/[^0-9]/g, '');
    const shares = parseInt(row.querySelector('.p-shares').value) || 1;
    totalShares += shares;

    participants.push({
      id: `p_${Date.now()}_${idx}`,
      name: pName,
      phone: pPhone,
      shares: shares
    });
  });

  if (totalShares !== totalMonths) {
    alert(`Total assigned shares (${totalShares}) must equal total months/slots (${totalMonths}). Adjust member shares or total months.`);
    return;
  }

  // Expand participants into monthly payout slots (e.g., 2 shares = 2 separate payout months)
  const expandedSlots = [];
  participants.forEach(p => {
    for (let s = 1; s <= p.shares; s++) {
      expandedSlots.push({
        participantId: p.id,
        recipientName: p.shares > 1 ? `${p.name} (Share #${s})` : p.name
      });
    }
  });

  // Build Month-by-Month Schedule & Payment Ledger
  const schedule = [];
  for (let m = 0; m < totalMonths; m++) {
    const isPastMonth = m < completedMonths;
    const payments = {};
    participants.forEach(p => {
      payments[p.id] = isPastMonth; // Auto-mark past months paid for ongoing committees
    });

    schedule.push({
      monthNumber: m + 1,
      calendarLabel: addMonthsToYearMonth(startMonth, m),
      recipientId: expandedSlots[m].participantId,
      recipientName: expandedSlots[m].recipientName,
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
// Committee Detail & Monthly Ledger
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

  // Header Metrics
  document.getElementById('detail-title').textContent = bc.name;
  document.getElementById('detail-per-share').textContent = `PKR ${bc.amountPerShare.toLocaleString()}`;
  document.getElementById('detail-total-pot').textContent = `PKR ${totalPot.toLocaleString()}`;
  document.getElementById('detail-duration').textContent = `${bc.totalMonths} Months`;

  const completedMonths = bc.schedule.filter(s => s.payoutDelivered).length;
  document.getElementById('detail-status-badge').textContent =
    completedMonths === bc.totalMonths ? 'Completed' : `${completedMonths} of ${bc.totalMonths} Paid Out`;

  // Month Navigator
  document.getElementById('current-month-label').textContent = `Month ${monthObj.monthNumber} of ${bc.totalMonths}`;
  document.getElementById('current-calendar-month').textContent = monthObj.calendarLabel;

  // Recipient Card
  document.getElementById('month-recipient-name').textContent = monthObj.recipientName;
  document.getElementById('month-recipient-meta').textContent =
    `Slot #${monthObj.monthNumber} • Receives PKR ${totalPot.toLocaleString()}`;
  document.getElementById('chk-payout-delivered').checked = monthObj.payoutDelivered;

  // Calculate Collected Amount Dynamically
  let collectedAmount = 0;
  bc.participants.forEach(p => {
    if (monthObj.payments[p.id]) {
      collectedAmount += bc.amountPerShare * p.shares;
    }
  });

  const remainingAmount = totalPot - collectedAmount;
  const pct = Math.round((collectedAmount / totalPot) * 100);

  document.getElementById('collection-fraction').textContent =
    `PKR ${collectedAmount.toLocaleString()} / PKR ${totalPot.toLocaleString()}`;
  document.getElementById('collection-progress-bar').style.width = `${pct}%`;
  document.getElementById('collection-remaining-text').textContent =
    remainingAmount === 0
      ? '100% collected! Ready to disburse payout.'
      : `PKR ${remainingAmount.toLocaleString()} pending from unpaid members`;

  // Render Participant Checklist
  const checklistEl = document.getElementById('checklist-container');
  checklistEl.innerHTML = bc.participants.map(p => {
    const isPaid = !!monthObj.payments[p.id];
    const memberDue = bc.amountPerShare * p.shares;

    return `
      <div class="member-row ${isPaid ? 'paid' : ''}">
        <div class="member-left">
          <input type="checkbox" class="pay-checkbox" ${isPaid ? 'checked' : ''}
            onchange="toggleMemberPayment('${p.id}', this.checked)" />
          <div>
            <div class="member-name">
              ${escapeHtml(p.name)}
              ${p.shares > 1 ? `<span class="share-badge">${p.shares}x Shares</span>` : ''}
            </div>
            <div class="member-meta">${isPaid ? 'Paid & Verified' : 'Pending Payment'}</div>
          </div>
        </div>
        <div class="member-right">
          <span class="member-due">PKR ${memberDue.toLocaleString()}</span>
          ${!isPaid ? `<button class="btn-wa-mini" onclick="sendSingleWhatsApp('${p.id}')">Remind</button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

function toggleMemberPayment(participantId, isChecked) {
  const bc = getActiveBc();
  if (!bc) return;
  bc.schedule[activeMonthIndex].payments[participantId] = isChecked;
  saveState();
  renderCommitteeDetail();
}

// ==========================================
// WhatsApp Reminders (1st & 5th of Month)
// ==========================================
function sendSingleWhatsApp(participantId, reminderType = '1st') {
  const bc = getActiveBc();
  if (!bc) return;
  const monthObj = bc.schedule[activeMonthIndex];
  const member = bc.participants.find(p => p.id === participantId);
  if (!member) return;

  const due = bc.amountPerShare * member.shares;
  const text = buildReminderText(bc.name, monthObj.calendarLabel, member.name, due, member.shares, monthObj.recipientName, reminderType);

  const url = member.phone
    ? `https://wa.me/${member.phone}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;

  window.open(url, '_blank');
}

function sendWhatsAppReminder(reminderType) {
  const bc = getActiveBc();
  if (!bc) return;
  const monthObj = bc.schedule[activeMonthIndex];

  const unpaidMembers = bc.participants.filter(p => !monthObj.payments[p.id]);
  if (unpaidMembers.length === 0) {
    alert('All members have already paid for this month!');
    return;
  }

  // If 1 unpaid member with phone, open direct chat; otherwise build formatted group/broadcast notice
  if (unpaidMembers.length === 1 && unpaidMembers[0].phone) {
    sendSingleWhatsApp(unpaidMembers[0].id, reminderType);
    return;
  }

  const headerLine = reminderType === '1st'
    ? `*BC Monthly Reminder (1st of Month)*`
    : `*BC Final Payment Reminder (5th of Month)*`;

  const memberLines = unpaidMembers.map(m => {
    const due = bc.amountPerShare * m.shares;
    return `• ${m.name} (${m.shares} share${m.shares > 1 ? 's' : ''}): *PKR ${due.toLocaleString()}*`;
  }).join('\n');

  const fullMessage = `${headerLine}\n\nCommittee: *${bc.name}*\nMonth: *${monthObj.calendarLabel}*\nThis Month's Payout Recipient: *${monthObj.recipientName}*\n\nPending Contributions:\n${memberLines}\n\nKindly transfer your share at your earliest convenience so we can disburse the payout on time. Thank you!`;

  window.open(`https://wa.me/?text=${encodeURIComponent(fullMessage)}`, '_blank');
}

function buildReminderText(bcName, monthLabel, memberName, amount, shares, recipientName, reminderType) {
  const intro = reminderType === '1st'
    ? `Assalam-o-Alaikum ${memberName}, friendly 1st-of-the-month reminder for your *${bcName}* contribution.`
    : `Assalam-o-Alaikum ${memberName}, gentle 5th-of-the-month follow-up for your pending *${bcName}* contribution.`;

  return `${intro}\n\n• Month: *${monthLabel}*\n• Shares: *${shares}*\n• Amount Due: *PKR ${amount.toLocaleString()}*\n• Payout Recipient: *${recipientName}*\n\nPlease share the payment screenshot once transferred. Thank you!`;
}

// ==========================================
// BC Smart Planner & Suggestion Engine
// ==========================================
function runSmartPlanner() {
  const mode = document.getElementById('planner-mode').value;
  const resultsEl = document.getElementById('planner-results');
  let cardsHtml = '';

  if (mode === 'known_installment') {
    const inst = parseInt(document.getElementById('plan-inst-amount').value) || 0;
    const months = parseInt(document.getElementById('plan-inst-months').value) || 0;
    const myShares = parseInt(document.getElementById('plan-inst-myshares').value) || 1;

    const singlePot = inst * months;
    const myMonthly = inst * myShares;
    const myTotalReturn = singlePot * myShares;

    cardsHtml = `
      <div class="plan-suggestion-card">
        <h4>Standard ${months}-Month Plan</h4>
        <p>With <strong>${months} total slots</strong> at <strong>PKR ${inst.toLocaleString()}/share</strong>, each monthly payout is <strong>PKR ${singlePot.toLocaleString()}</strong>.</p>
        <p>With <strong>${myShares} share(s)</strong>, you pay <strong>PKR ${myMonthly.toLocaleString()}/month</strong> and receive <strong>PKR ${myTotalReturn.toLocaleString()}</strong> total across ${myShares} payout month(s).</p>
        <button class="btn-primary btn-sm" onclick="applySuggestedPlan(${inst}, ${months})">Use This Plan</button>
      </div>
    `;
  } else if (mode === 'known_target') {
    const target = parseInt(document.getElementById('plan-targ-amount').value) || 0;
    const months = parseInt(document.getElementById('plan-targ-months').value) || 10;

    const exactShare = Math.ceil(target / months);
    const altMonths1 = Math.max(4, months - 2);
    const altMonths2 = months + 2;

    cardsHtml = `
      <div class="plan-suggestion-card">
        <h4>Recommended: ${months} Months × PKR ${exactShare.toLocaleString()}</h4>
        <p>To collect <strong>PKR ${target.toLocaleString()}</strong> in ${months} months, you need <strong>${months} shares</strong> paying <strong>PKR ${exactShare.toLocaleString()}/month</strong> each.</p>
        <button class="btn-primary btn-sm" onclick="applySuggestedPlan(${exactShare}, ${months})">Use This Plan</button>
      </div>
      <div class="plan-suggestion-card">
        <h4>Faster Option: ${altMonths1} Months × PKR ${Math.ceil(target / altMonths1).toLocaleString()}</h4>
        <p>Fewer participants (${altMonths1} slots), higher monthly installment of <strong>PKR ${Math.ceil(target / altMonths1).toLocaleString()}</strong>.</p>
        <button class="btn-secondary btn-sm" onclick="applySuggestedPlan(${Math.ceil(target / altMonths1)}, ${altMonths1})">Use Faster Plan</button>
      </div>
      <div class="plan-suggestion-card">
        <h4>Lighter Installment: ${altMonths2} Months × PKR ${Math.ceil(target / altMonths2).toLocaleString()}</h4>
        <p>More participants (${altMonths2} slots), lower monthly burden of <strong>PKR ${Math.ceil(target / altMonths2).toLocaleString()}</strong>.</p>
        <button class="btn-secondary btn-sm" onclick="applySuggestedPlan(${Math.ceil(target / altMonths2)}, ${altMonths2})">Use Lighter Plan</button>
      </div>
    `;
  } else if (mode === 'known_budget') {
    const budget = parseInt(document.getElementById('plan-budg-monthly').value) || 0;
    const target = parseInt(document.getElementById('plan-budg-target').value) || 0;

    const neededMonths = Math.max(2, Math.round(target / budget));
    const exactPot = budget * neededMonths;
    const halfShareAmount = Math.round(budget / 2);
    const doubleSlots = neededMonths * 2;

    cardsHtml = `
      <div class="plan-suggestion-card">
        <h4>Option 1: 1 Share @ PKR ${budget.toLocaleString()}/month</h4>
        <p>Run a <strong>${neededMonths}-month committee</strong> with ${neededMonths} participants. Total payout: <strong>PKR ${exactPot.toLocaleString()}</strong>.</p>
        <button class="btn-primary btn-sm" onclick="applySuggestedPlan(${budget}, ${neededMonths})">Use 1-Share Plan</button>
      </div>
      <div class="plan-suggestion-card">
        <h4>Option 2: 2 Shares @ PKR ${halfShareAmount.toLocaleString()}/share</h4>
        <p>Set base share to <strong>PKR ${halfShareAmount.toLocaleString()}</strong> across <strong>${doubleSlots} slots</strong>. You take 2 shares (paying PKR ${budget.toLocaleString()}/month) and receive two payouts totaling <strong>PKR ${exactPot.toLocaleString()}</strong>.</p>
        <button class="btn-secondary btn-sm" onclick="applySuggestedPlan(${halfShareAmount}, ${doubleSlots})">Use 2-Share Plan</button>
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