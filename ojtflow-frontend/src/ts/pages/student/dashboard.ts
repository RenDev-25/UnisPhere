// src/ts/pages/student/dashboard.ts

import { initAppShell } from '../../core/app-shell';

import { qs, escapeHtml } from '../../utils/dom';
import { initCountUp } from '../../components/count-up';
import { formatNumber } from '../../utils/format';

import {
  renderKpiCard,
  renderInfoTile
} from '../../components/kpi-card';



import { getStudentDashboard } from '../../services/dashboard.service';
import { createDonutChart, type DonutChartItem } from '../../charts/donut-chart';


// =============================================
// 1. INITIALIZE APPLICATION SHELL
// =============================================

initAppShell();

let dashboardLoaded = false;
let dashboardLoading = false;
let applicationStatusChart: ReturnType<typeof createDonutChart> | null = null;
async function loadStudentDashboard(): Promise<void> {
  if (dashboardLoading) return;
  dashboardLoading = true;
  try {
  const data = await getStudentDashboard();
// =============================================
// 2. GET DASHBOARD DATA
// =============================================

const {
  student,
  eligibility,
  deploymentStatus,
  applications,
  requirements
} = data;


// =============================================
// 4. WELCOME CARD
// =============================================

qs('#welcome').innerHTML = `

  <h1 class="t-display-lg">
    Welcome back, ${escapeHtml(student.firstName)}!
  </h1>

  <p class="dashboard-welcome__subtitle">
    Here's an overview of your OJT journey and current progress.
  </p>

`;


// Student status badges
qs('#welcome-pills').innerHTML = '';


// Five student information tiles
qs('#student-info').innerHTML = [

  renderInfoTile({
    label: 'Student Name',
    value: student.name
  }),

  renderInfoTile({
    label: 'Student Number',
    value: student.studentNumber
  }),

  renderInfoTile({
    label: 'College',
    value: student.college
  }),

  renderInfoTile({
    label: 'Program',
    value: student.program
  }),

  renderInfoTile({
    label: 'Academic Year',
    value: student.academicYear
  })

].join('');


// =============================================
// 5. FOUR KPI CARDS
// =============================================

qs('#kpis').innerHTML = [

  // OJT Eligibility
  renderKpiCard({
    label: 'OJT Eligibility',
    value: eligibility,
    chip: eligibility === 'Eligible' ? 'Eligible' : eligibility === 'Not Eligible' ? 'Not Eligible' : 'For Review',
    caption: 'Current qualification status',
    iconName: 'school',
    accent: 'red'
  }),

  // Applications
  renderKpiCard({
    label: 'Applications',
    value: applications.total,
    caption: 'Total submitted company applications',
    iconName: 'folder_open',
    accent: 'navy'
  }),

  // Requirements
  renderKpiCard({
    label: 'Requirements',
    value: `${requirements.completed}/${requirements.total}`,
    chip: `${requirements.completed} passed`,
    caption: 'Requirements physically verified by the OJT Office',
    iconName: 'description',
    accent: 'red'
  }),

  // Deployment Status
  renderKpiCard({
    label: 'Deployment Status',
    value: deploymentStatus,
    chip: deploymentStatus === 'Deployed' ? 'Official' : 'Pending',
    caption: 'Current deployment status',
    iconName: 'work',
    accent: 'amber'
  })

].join('');


// =============================================
// 6. APPLICATION STATUS ANALYTICS
// =============================================

// Total application count
qs('#application-total-chip').textContent =
  `Total: ${formatNumber(applications.total)}`;

qs('#chart-total').textContent =
  formatNumber(applications.total);

qs('#application-total-footer').textContent =
  formatNumber(applications.total);


// Application status legend
const applicationLegend = [

  {
    label: 'Under Review',
    value: applications.underReview,
    color: 'review'
  },

  {
    label: 'Accepted',
    value: applications.accepted,
    color: 'accepted'
  },

  {
    label: 'Rejected',
    value: applications.rejected,
    color: 'rejected'
  },

  {
    label: 'Pending',
    value: applications.pending,
    color: 'pending'
  },
  {
    label: 'Cancelled',
    value: applications.cancelled,
    color: 'rejected'
  }

];

const chartCanvas = document.querySelector<HTMLCanvasElement>('#application-status-chart');
const chartSegments: DonutChartItem[] = [
  { label: 'Under Review', value: applications.underReview, color: '#64748b' },
  { label: 'Accepted', value: applications.accepted, color: '#16a34a' },
  { label: 'Rejected', value: applications.rejected, color: '#dc2626' },
  { label: 'Pending', value: applications.pending, color: '#d97706' },
  { label: 'Cancelled', value: applications.cancelled, color: '#94a3b8' },
].filter((segment) => segment.value > 0);
if (chartCanvas) {
  applicationStatusChart?.destroy();
  applicationStatusChart = null;
  const chartContainer = chartCanvas.parentElement;
  const centerLabel = chartContainer?.querySelector<HTMLElement>('.dashboard-donut__center');
  chartContainer?.querySelector('[data-student-chart-empty]')?.remove();

  if (chartSegments.length) {
    chartCanvas.hidden = false;
    if (centerLabel) centerLabel.hidden = false;
    applicationStatusChart = createDonutChart(chartCanvas, chartSegments);
  } else {
    chartCanvas.hidden = true;
    if (centerLabel) centerLabel.hidden = true;
    const empty = document.createElement('p');
    empty.dataset.studentChartEmpty = 'true';
    empty.className = 'student-dashboard-chart-empty';
    empty.textContent = 'No application records available yet. Your chart will appear here once you submit an application.';
    chartContainer?.append(empty);
  }
}

qs('#application-legend').innerHTML = applicationLegend
  .map((item) => `

    <div class="dashboard-legend__item">

      <span
        class="dashboard-legend__dot dashboard-legend__dot--${item.color}"
        aria-hidden="true"
      ></span>

      <span class="dashboard-legend__label">
        ${escapeHtml(item.label)}
      </span>

      <strong class="dashboard-legend__value">
        ${formatNumber(item.value)}
      </strong>

    </div>

  `)
  .join('');


// =============================================
// 7. OJT REQUIREMENTS COMPLETION
// =============================================

// Four requirement summary tiles
qs('#requirements-summary').innerHTML = [

  renderInfoTile({
    label: 'Total',
    value: requirements.total
  }),

  renderInfoTile({
    label: 'Passed',
    value: requirements.completed
  }),

  renderInfoTile({
    label: 'Pending',
    value: requirements.pendingVerification
  }),

  renderInfoTile({
    label: 'Missing',
    value: requirements.forRevision
  })

].join('');


// Requirement status rows
qs('#requirements-completed').textContent =
  formatNumber(requirements.completed);

qs('#requirements-pending').textContent =
  formatNumber(requirements.pendingVerification);

qs('#requirements-revision').textContent =
  formatNumber(requirements.forRevision);



  // =============================================
// PHASE 9 — COUNT-UP ANIMATIONS
// =============================================

initCountUp(650, !dashboardLoaded);
  dashboardLoaded = true;
  } finally { dashboardLoading = false; }
}

void loadStudentDashboard();
window.addEventListener('focus', () => void loadStudentDashboard());
window.addEventListener('storage', event => {
  if (['ojtflow_applications', 'ojtflow_student_requirements', 'ojtflow_requirements_updated', 'ojtflow_student_eligibility', 'ojtflow_deployments', 'ojtflow_company_records_updated'].includes(event.key || '')) void loadStudentDashboard();
});
