const content = document.getElementById('page-content');
const modal = document.getElementById('record-modal');
const form = document.getElementById('record-form');
const state = { page: 'dashboard', search: '', segment: '' };
const pageNames = {
  dashboard: 'Inicio',
  customers: 'Clientes',
  promotions: 'Promociones',
  interactions: 'Reclamos y observaciones',
  reports: 'Reportes'
};
const segments = {
  nuevo: 'Nuevo',
  ocasional: 'Ocasional',
  frecuente: 'Frecuente',
  preferente: 'Preferente'
};

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    headers: options.body ? { 'Content-Type': 'application/json' } : {},
    ...options
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'No se pudo completar la operación.');
  return result;
}

function toast(message, error = false) {
  const element = document.getElementById('app-toast');
  element.textContent = message;
  element.classList.toggle('toast-error', error);
  element.classList.add('toast-visible');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.classList.remove('toast-visible'), 3000);
}

function heading(title, description, button = '') {
  return `<div class="page-heading"><div><p class="eyebrow">ATLANTIC CITY</p><h1>${title}</h1><p>${description}</p></div>${button}</div>`;
}

function actionButton(label, resource) {
  return `<button class="button button-gold" data-action="create" data-resource="${resource}">+ ${label}</button>`;
}

function emptyState(message) {
  return `<div class="empty-state"><span>♦</span><p>${escapeHtml(message)}</p></div>`;
}

function badge(value) {
  return `<span class="badge">${escapeHtml(segments[value] || String(value).replace('_', ' '))}</span>`;
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? escapeHtml(value)
    : date.toLocaleDateString('es', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatMoney(value) {
  return new Intl.NumberFormat('es-PE', {
    style: 'currency',
    currency: 'PEN',
    minimumFractionDigits: 2
  }).format(Number(value || 0));
}

function statCard(label, value, note) {
  return `<article class="stat-card"><span class="stat-label">${label}</span><strong>${escapeHtml(value)}</strong><small>${note}</small></article>`;
}

async function navigate(page = state.page) {
  if (!pageNames[page]) return;
  state.page = page;
  document.getElementById('page-crumb').textContent = pageNames[page];
  document.querySelectorAll('.nav-link').forEach((button) => {
    button.classList.toggle('active', button.dataset.page === page);
  });
  document.getElementById('sidebar').classList.remove('sidebar-open');

  try {
    if (page === 'dashboard') await renderDashboard();
    if (page === 'customers') await renderCustomers();
    if (page === 'promotions') await renderPromotions();
    if (page === 'interactions') await renderInteractions();
    if (page === 'reports') await renderReports();
  } catch (error) {
    content.innerHTML = `${heading(pageNames[page], 'No se pudo cargar la información.')}<p class="error-message">${escapeHtml(error.message)}</p>`;
  }
}

async function renderDashboard() {
  const data = await api('/api/dashboard');
  const segmentCounts = Object.fromEntries(data.segments.map((row) => [row.segment, Number(row.total)]));
  const allSegments = Object.entries(segments).map(([key, name]) => [key, name, segmentCounts[key] || 0]);
  const max = Math.max(1, ...allSegments.map((item) => item[2]));

  content.innerHTML = `
    ${heading('Resumen general', 'Clientes, visitas y promociones en un solo lugar.')}
    <div class="stats-grid">
      ${statCard('Clientes registrados', data.customers, 'Base de clientes')}
      ${statCard('Promociones activas', data.promotions, 'Vigentes hoy')}
      ${statCard('Visitas', data.visits, 'En los últimos 12 meses')}
      ${statCard('Consumo registrado', formatMoney(data.spent), 'En los últimos 12 meses')}
    </div>
    <div class="dashboard-grid">
      <section class="panel-card">
        <div class="panel-heading"><div><h2>Clientes por segmento</h2><p>Clasificación automática según visitas y consumo de los últimos 12 meses</p></div></div>
        <div class="segment-list">${allSegments.map(([key, name, total]) => `
          <div class="segment-row"><span>${name}</span><div class="progress"><span style="width:${Math.round(total / max * 100)}%"></span></div><strong>${total}</strong></div>`).join('')}
        </div>
      </section>
      <section class="panel-card">
        <div class="panel-heading"><div><h2>Clientes recientes</h2><p>Últimos registros agregados</p></div><button class="text-button" data-page="customers">Ver clientes</button></div>
        ${data.recentCustomers.length ? customerTable(data.recentCustomers, false) : emptyState('Todavía no hay clientes registrados.')}
      </section>
    </div>`;
}

function customerTable(customers, actions = true) {
  return `<div class="table-wrap"><table>
    <thead><tr><th>Cliente</th><th>Documento</th><th>Contacto</th><th>Segmento</th>${actions ? '<th>Visitas</th><th>Consumo</th><th>Acciones</th>' : ''}</tr></thead>
    <tbody>${customers.map((customer) => `<tr>
      <td><strong>${escapeHtml(customer.full_name)}</strong><small>Registrado ${formatDate(customer.created_at)}</small></td>
      <td>${escapeHtml(customer.document_number)}</td>
      <td>${escapeHtml(customer.email || '—')}<small>${escapeHtml(customer.phone || '')}</small></td>
      <td>${badge(customer.segment)}</td>
      ${actions ? `<td>${Number(customer.visit_count)}</td><td>${formatMoney(customer.total_spent)}</td>
      <td><div class="table-actions">
        <button class="icon-button" title="Ver ficha" data-action="profile" data-id="${customer.id}">Ficha</button>
        <button class="icon-button" title="Registrar visita" data-action="visit" data-id="${customer.id}">Visita</button>
        <button class="icon-button" title="Editar cliente" data-action="edit" data-resource="customer" data-id="${customer.id}">Editar</button>
        <button class="icon-button danger" title="Eliminar cliente" data-action="delete" data-resource="customer" data-id="${customer.id}">Borrar</button>
      </div></td>` : ''}
    </tr>`).join('')}</tbody></table></div>`;
}

async function renderCustomers() {
  const query = new URLSearchParams({ search: state.search, segment: state.segment });
  const customers = await api(`/api/customers?${query}`);
  content.innerHTML = `
    ${heading('Clientes', 'Busca, registra y mantén el historial de cada cliente.', actionButton('Nuevo cliente', 'customer'))}
    <section class="panel-card">
      <p class="classification-note"><strong>Segmentación automática:</strong> Nuevo (&lt; 2 visitas), Ocasional (2+ si no alcanza otro segmento), Frecuente (5+ y S/ 500+), Preferente (10+ y S/ 1,000+). Se calcula con visitas y consumo de los últimos 12 meses.</p>
      <div class="filter-row">
        <input id="customer-search" class="input search-input" type="search" placeholder="Buscar por nombre, documento o correo" value="${escapeHtml(state.search)}">
        <select id="customer-segment" class="input segment-filter">
          <option value="">Todos los segmentos</option>
          ${Object.entries(segments).map(([key, name]) => `<option value="${key}" ${state.segment === key ? 'selected' : ''}>${name}</option>`).join('')}
        </select>
      </div>
      ${customers.length ? customerTable(customers) : emptyState('No se encontraron clientes.')}
    </section>`;

  let timer;
  document.getElementById('customer-search').addEventListener('input', (event) => {
    state.search = event.target.value;
    clearTimeout(timer);
    timer = setTimeout(() => renderCustomers().catch((error) => toast(error.message, true)), 250);
  });
  document.getElementById('customer-segment').addEventListener('change', (event) => {
    state.segment = event.target.value;
    renderCustomers().catch((error) => toast(error.message, true));
  });
}

async function renderPromotions() {
  const promotions = await api('/api/promotions');
  content.innerHTML = `
    ${heading('Promociones', 'Crea ofertas y asígnalas a un segmento de clientes.', actionButton('Nueva promoción', 'promotion'))}
    <section class="panel-card">
      ${promotions.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Promoción</th><th>Segmento</th><th>Clientes</th><th>Descuento</th><th>Vigencia</th><th>Estado</th><th>Acciones</th></tr></thead>
        <tbody>${promotions.map((item) => `<tr>
          <td><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.description || '')}</small></td>
          <td>${escapeHtml(item.segment === 'todos' ? 'Todos' : segments[item.segment])}</td>
          <td>${Number(item.eligible_customers)}</td>
          <td>${Number(item.discount)}%</td>
          <td>${formatDate(item.start_date)} – ${formatDate(item.end_date)}</td>
          <td>${escapeHtml(item.status)}</td>
          <td><div class="table-actions">
            <button class="icon-button" data-action="edit" data-resource="promotion" data-id="${item.id}">Editar</button>
            <button class="icon-button danger" data-action="delete" data-resource="promotion" data-id="${item.id}">Borrar</button>
          </div></td>
        </tr>`).join('')}</tbody></table></div>` : emptyState('Aún no hay promociones.')}
    </section>`;
}

async function renderInteractions() {
  const interactions = await api('/api/interactions');
  const statusLabels = { pendiente: 'Pendiente', seguimiento: 'En seguimiento', resuelto: 'Resuelto' };
  content.innerHTML = `
    ${heading('Reclamos y observaciones', 'Registra comentarios de clientes y da seguimiento a su estado.', actionButton('Nuevo registro', 'interaction'))}
    <section class="panel-card">
      ${interactions.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Fecha</th><th>Cliente</th><th>Tipo</th><th>Detalle</th><th>Estado</th><th>Acción</th></tr></thead>
        <tbody>${interactions.map((item) => `<tr>
          <td>${formatDate(item.created_at)}</td>
          <td><strong>${escapeHtml(item.customer_name)}</strong></td>
          <td>${item.type === 'reclamo' ? 'Reclamo' : 'Observación'}</td>
          <td>${escapeHtml(item.description)}</td>
          <td><select class="input interaction-status" data-id="${item.id}" aria-label="Estado del registro">
            ${Object.entries(statusLabels).map(([key, label]) => `<option value="${key}" ${item.status === key ? 'selected' : ''}>${label}</option>`).join('')}
          </select></td>
          <td><button class="icon-button" data-action="save-interaction" data-id="${item.id}">Guardar estado</button></td>
        </tr>`).join('')}</tbody></table></div>` : emptyState('Aún no hay reclamos u observaciones registrados.')}
    </section>`;
}

async function renderReports() {
  const report = await api('/api/reports');
  const segmentTotals = Object.fromEntries(report.segments.map((row) => [row.segment, Number(row.total)]));
  const promotionTotals = Object.fromEntries(report.promotions.map((row) => [row.status, Number(row.total)]));
  const monthlyTotals = Object.fromEntries(report.monthly.map((row) => [row.month, Number(row.total)]));
  const monthLabels = Array.from({ length: 12 }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - 11 + index);
    return {
      key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
      name: date.toLocaleDateString('es', { month: 'short', year: '2-digit' })
    };
  });

  content.innerHTML = `
    ${heading('Reportes', 'Datos actualizados de clientes, visitas y promociones.', '<button class="button button-light" data-action="export">Exportar CSV</button>')}
    <div class="stats-grid report-stats">
      ${statCard('Visitas registradas', report.visits, 'Últimos 12 meses')}
      ${statCard('Consumo total', formatMoney(report.spent), 'Últimos 12 meses')}
      ${statCard('Promociones activas', promotionTotals.activa || 0, 'En total')}
      ${statCard('Promociones en borrador', promotionTotals.borrador || 0, 'En total')}
    </div>
    <div class="reports-grid">
      <section class="panel-card"><div class="panel-heading"><div><h2>Clientes por segmento</h2><p>Clasificación actual</p></div></div>
        ${Object.entries(segments).map(([key, name]) => `<div class="report-row"><span>${name}</span><strong>${segmentTotals[key] || 0}</strong></div>`).join('')}
      </section>
      <section class="panel-card"><div class="panel-heading"><div><h2>Nuevos clientes</h2><p>Registros de los últimos 12 meses</p></div></div>
        ${monthLabels.map((month) => `<div class="report-row"><span>${month.name}</span><strong>${monthlyTotals[month.key] || 0}</strong></div>`).join('')}
      </section>
      <section class="panel-card promotion-usage"><div class="panel-heading"><div><h2>Promociones más utilizadas</h2><p>Usos registrados en los últimos 12 meses</p></div></div>
        ${report.promotionUsage.length ? `<div class="table-wrap"><table><thead><tr><th>Promoción</th><th>Usos</th></tr></thead><tbody>
          ${report.promotionUsage.map((item) => `<tr><td>${escapeHtml(item.title)}</td><td>${Number(item.uses)}</td></tr>`).join('')}
        </tbody></table></div>` : emptyState('Aún no hay promociones registradas.')}</section>
    </div>`;
  document.querySelector('[data-action="export"]').addEventListener('click', () => exportReport(report));
}

function exportReport(report) {
  const rows = [['Sección', 'Categoría', 'Cantidad']];
  report.segments.forEach((row) => rows.push(['Clientes', row.segment, row.total]));
  report.monthly.forEach((row) => rows.push(['Altas mensuales', row.month, row.total]));
  report.promotions.forEach((row) => rows.push(['Promociones', row.status, row.total]));
  report.promotionUsage.forEach((row) => rows.push(['Uso de promociones', row.title, row.uses]));
  rows.push(['Visitas', 'Últimos 12 meses', report.visits], ['Consumo (S/)', 'Últimos 12 meses', report.spent]);
  const csv = rows.map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  link.download = 'reporte-atlantic-city.csv';
  link.click();
  URL.revokeObjectURL(link.href);
}

function inputField(name, label, value = '', type = 'text', options = {}) {
  const required = options.required ? 'required' : '';
  const wide = options.wide ? ' field-wide' : '';
  const min = options.min === undefined ? '' : `min="${options.min}"`;
  const max = options.max === undefined ? '' : `max="${options.max}"`;
  const step = options.step ? `step="${options.step}"` : '';
  if (type === 'select') {
    const choices = options.choices.map(([key, name]) => `
      <option value="${escapeHtml(key)}" ${value === key ? 'selected' : ''}>${escapeHtml(name)}</option>`).join('');
    return `<label class="field${wide}">${label}<select class="input" name="${name}" ${required}>${choices}</select></label>`;
  }
  if (type === 'textarea') {
    return `<label class="field field-wide">${label}<textarea class="input" name="${name}" rows="3">${escapeHtml(value || '')}</textarea></label>`;
  }
  return `<label class="field${wide}">${label}<input class="input" name="${name}" type="${type}" value="${type === 'password' ? '' : escapeHtml(value || '')}" ${required} ${min} ${max} ${step}></label>`;
}

async function openForm(resource, id = '') {
  let record = {};
  if (id) {
    if (resource === 'customer') record = (await api(`/api/customers/${id}`)).customer;
    if (resource === 'promotion') record = (await api('/api/promotions')).find((item) => Number(item.id) === Number(id));
    if (!record) throw new Error('No se encontró el registro.');
  }

  const fields = document.getElementById('modal-fields');
  const titles = { customer: 'cliente', promotion: 'promoción', visit: 'visita' };
  document.getElementById('modal-title').textContent = `${id ? 'Editar' : 'Nuevo'} ${titles[resource]}`;
  if (resource === 'customer') {
    fields.innerHTML = `
      ${inputField('full_name', 'Nombre completo', record.full_name, 'text', { required: true })}
      ${inputField('document_number', 'Documento', record.document_number, 'text', { required: true })}
      ${inputField('email', 'Correo electrónico', record.email, 'email')}
      ${inputField('phone', 'Teléfono', record.phone, 'tel')}
      ${inputField('birth_date', 'Fecha de nacimiento', record.birth_date, 'date')}
      ${inputField('notes', 'Notas', record.notes, 'textarea')}`;
  } else if (resource === 'promotion') {
    const today = new Date().toISOString().slice(0, 10);
    fields.innerHTML = `
      ${inputField('title', 'Nombre', record.title, 'text', { required: true, wide: true })}
      ${inputField('description', 'Descripción', record.description, 'textarea')}
      ${inputField('segment', 'Asignar a', record.segment || 'todos', 'select', { choices: [['todos', 'Todos los clientes'], ...Object.entries(segments)] })}
      ${inputField('discount', 'Descuento (%)', record.discount ?? 0, 'number', { min: 0, max: 100, step: '0.01', required: true })}
      ${inputField('start_date', 'Desde', record.start_date || today, 'date', { required: true })}
      ${inputField('end_date', 'Hasta', record.end_date || today, 'date', { required: true })}
      ${inputField('status', 'Estado', record.status || 'borrador', 'select', { choices: [['borrador', 'Borrador'], ['activa', 'Activa'], ['finalizada', 'Finalizada']] })}`;
  } else if (resource === 'interaction') {
    const customers = await api('/api/customers?search=&segment=');
    fields.innerHTML = `
      ${inputField('customer_id', 'Cliente', '', 'select', {
        required: true,
        wide: true,
        choices: customers.map((customer) => [String(customer.id), `${customer.full_name} (${customer.document_number})`])
      })}
      ${inputField('type', 'Tipo', 'reclamo', 'select', { choices: [['reclamo', 'Reclamo'], ['observacion', 'Observación']] })}
      ${inputField('description', 'Detalle', '', 'textarea')}`;
  } else {
    const promotions = await api('/api/promotions');
    fields.innerHTML = `
      ${inputField('visit_date', 'Fecha y hora', new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16), 'datetime-local', { required: true })}
      ${inputField('amount', 'Monto consumido (S/)', '0', 'number', { min: 0, step: '0.01', required: true })}
      ${inputField('channel', 'Canal', 'presencial', 'select', { choices: [['presencial', 'Presencial'], ['telefonico', 'Telefónico'], ['en_linea', 'En línea']] })}
      ${inputField('promotion_id', 'Promoción utilizada (opcional)', '', 'select', { choices: [['', 'Sin promoción'], ...promotions.map((item) => [String(item.id), item.title])] })}
      ${inputField('notes', 'Notas', '', 'textarea')}`;
  }

  form.dataset.resource = resource;
  form.dataset.id = id;
  document.getElementById('modal-actions').hidden = false;
  modal.hidden = false;
}

async function showCustomerProfile(id) {
  const { customer, visits } = await api(`/api/customers/${id}`);
  document.getElementById('modal-title').textContent = `Ficha de ${customer.full_name}`;
  document.getElementById('modal-fields').innerHTML = `
    <div class="profile-grid">
      <p><small>Documento</small><strong>${escapeHtml(customer.document_number)}</strong></p>
      <p><small>Correo</small><strong>${escapeHtml(customer.email || '—')}</strong></p>
      <p><small>Teléfono</small><strong>${escapeHtml(customer.phone || '—')}</strong></p>
      <p><small>Fecha de nacimiento</small><strong>${formatDate(customer.birth_date)}</strong></p>
      <p><small>Segmento</small><strong>${escapeHtml(segments[customer.segment] || customer.segment)}</strong></p>
      <p><small>Cliente desde</small><strong>${formatDate(customer.created_at)}</strong></p>
    </div>
    ${customer.notes ? `<p class="profile-notes">${escapeHtml(customer.notes)}</p>` : ''}
    <h3>Visitas recientes</h3>
    ${visits.length ? `<div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Monto</th><th>Canal</th><th>Notas</th></tr></thead><tbody>${visits.map((visit) => `
      <tr><td>${escapeHtml(String(visit.visit_date).slice(0, 16))}</td><td>${formatMoney(visit.amount)}</td><td>${escapeHtml(visit.channel.replace('_', ' '))}</td><td>${escapeHtml(visit.notes || '—')}</td></tr>`).join('')}</tbody></table></div>` : emptyState('Todavía no hay visitas.')}`;
  document.getElementById('modal-actions').hidden = true;
  modal.hidden = false;
}

async function removeRecord(resource, id) {
  const label = resource === 'customer' ? 'este cliente y su historial de visitas' : 'esta promoción';
  if (!window.confirm(`¿Eliminar ${label}? Esta acción no se puede deshacer.`)) return;
  await api(`/api/${resource === 'customer' ? 'customers' : 'promotions'}/${id}`, { method: 'DELETE' });
  toast('Registro eliminado.');
  await navigate();
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const resource = form.dataset.resource;
  const id = form.dataset.id;
  const values = Object.fromEntries(new FormData(form).entries());
  const url = resource === 'visit'
    ? `/api/customers/${id}/visits`
    : `/api/${resource === 'customer' ? 'customers' : resource === 'interaction' ? 'interactions' : 'promotions'}${id ? `/${id}` : ''}`;
  const method = id && resource !== 'visit' ? 'PUT' : 'POST';

  try {
    await api(url, { method, body: JSON.stringify(values) });
    modal.hidden = true;
    toast('Cambios guardados.');
    await navigate();
  } catch (error) {
    toast(error.message, true);
  }
});

document.getElementById('main-nav').addEventListener('click', (event) => {
  const button = event.target.closest('[data-page]');
  if (button) navigate(button.dataset.page);
});

content.addEventListener('click', async (event) => {
  const pageButton = event.target.closest('[data-page]');
  if (pageButton) return navigate(pageButton.dataset.page);
  const button = event.target.closest('[data-action]');
  if (!button) return;

  try {
    const { action, resource, id } = button.dataset;
    if (action === 'create') await openForm(resource);
    if (action === 'visit') await openForm('visit', id);
    if (action === 'edit') await openForm(resource, id);
    if (action === 'profile') await showCustomerProfile(id);
    if (action === 'delete') await removeRecord(resource, id);
    if (action === 'save-interaction') {
      const status = content.querySelector(`.interaction-status[data-id="${id}"]`).value;
      await api(`/api/interactions/${id}`, { method: 'PUT', body: JSON.stringify({ status }) });
      toast('Estado actualizado.');
      await renderInteractions();
    }
  } catch (error) {
    toast(error.message, true);
  }
});

modal.addEventListener('click', (event) => {
  if (event.target === modal || event.target.closest('[data-close]')) modal.hidden = true;
});

document.getElementById('mobile-menu').addEventListener('click', () => {
  document.getElementById('sidebar').classList.toggle('sidebar-open');
});

const loginScreen = document.getElementById('login-screen');
const appShell = document.getElementById('app-shell');
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');
let setupMode = false;

function showLogin() {
  appShell.hidden = true;
  loginScreen.hidden = false;
  setupMode = false;
  document.getElementById('login-title').textContent = 'Iniciar sesión';
  document.getElementById('login-description').textContent = 'Ingresa tus datos para acceder al panel.';
  document.querySelector('.login-button').textContent = 'Ingresar';
  document.getElementById('login-password').autocomplete = 'current-password';
  document.getElementById('login-email').focus();
}

function showSetup() {
  appShell.hidden = true;
  loginScreen.hidden = false;
  setupMode = true;
  document.getElementById('login-title').textContent = 'Crear administrador';
  document.getElementById('login-description').textContent = 'Crea la cuenta con tu correo y contraseña.';
  document.querySelector('.login-button').textContent = 'Crear cuenta';
  document.getElementById('login-password').autocomplete = 'new-password';
  document.getElementById('login-email').focus();
}

function showApp(session) {
  loginScreen.hidden = true;
  appShell.hidden = false;
  document.getElementById('user-label').textContent = session.name || 'Panel administrativo';
  navigate('dashboard');
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginError.hidden = true;

  const values = Object.fromEntries(new FormData(loginForm).entries());
  try {
    const session = await api(setupMode ? '/api/setup' : '/api/login', {
      method: 'POST',
      body: JSON.stringify(values)
    });
    loginForm.reset();
    showApp(session);
  } catch (error) {
    loginError.textContent = error.message;
    loginError.hidden = false;
  }
});

document.getElementById('logout-button').addEventListener('click', async () => {
  await api('/api/logout', { method: 'POST' });
  showLogin();
});

async function initializeAuth() {
  try {
    const status = await api('/api/status');
    if (status.setupRequired) return showSetup();
  } catch (error) {
    return showLogin();
  }

  api('/api/session')
    .then(showApp)
    .catch(showLogin);
}

initializeAuth();
