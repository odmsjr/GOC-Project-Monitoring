// Configuration
const API_URL = 'http://192.168.18.134:5000';

// Get auth token from localStorage
const AUTH_TOKEN = localStorage.getItem('centreon_auth_token');

// Redirect to login if not authenticated
if (!AUTH_TOKEN) {
    window.location.href = 'login.html';
}

// Add auth header to all fetch requests
function authFetch(url, options = {}) {
    const token = localStorage.getItem('centreon_auth_token');
    
    if (!token) {
        window.location.href = 'login.html';
        return Promise.reject('No token');
    }
    
    return fetch(url, {
        ...options,
        headers: {
            ...options.headers,
            'Content-Type': 'application/json',
            'X-Auth-Token': token
        }
    });
}

// DOM Elements
const criticalEl = document.getElementById('critical');
const warningEl = document.getElementById('warning');
const unknownEl = document.getElementById('unknown');
const servicesTableBody = document.getElementById('servicesTableBody');
const updateTimeSidebar = document.getElementById('updateTimeSidebar');
const sectionTitle = document.getElementById('sectionTitle');

// Filter Elements
const searchHostInput = document.getElementById('searchHost');
const searchServiceInput = document.getElementById('searchService');
const pollerFilterSelect = document.getElementById('pollerFilter');

// Store raw services data for each type
let cachedCriticalServices = [];
let cachedWarningServices = [];
let cachedUnknownServices = [];

// Current active table type
let currentTableType = 'critical';

// Current filter values
let currentFilters = {
    host: '',
    service: '',
    poller: 'all'
};

// Current sort state
let currentSort = {
    column: 'duration',
    direction: 'desc'
};

// List of all pollers (hardcoded for dropdown)
const ALL_POLLERS = [
    'ATPDPoller', 'BTLPoller', 'Central', 'DDPoller', 'GCPoller',
    'GDC1PollerA', 'GDC1PollerB', 'GDC1PollerC', 'GDC1Remote',
    'GDC2PollerA', 'GDC2PollerB', 'GDC2Remote', 'IAHPoller',
    'SGPoller', 'TURRemote', 'USADPollerA', 'USADPollerB', 'USADPollerC',
    'USADRemote', 'USCDPollerA', 'USCDPollerB', 'USCDRemote'
];

// Populate poller dropdown
function populatePollerDropdown() {
    if (!pollerFilterSelect) return;
    
    // Clear existing options (keep "All Pollers")
    while (pollerFilterSelect.options.length > 1) {
        pollerFilterSelect.remove(1);
    }
    
    // Add ALL pollers
    for (const poller of ALL_POLLERS) {
        const option = document.createElement('option');
        option.value = poller;
        option.textContent = poller;
        pollerFilterSelect.appendChild(option);
    }
    
    console.log(`Loaded ${ALL_POLLERS.length} pollers`);
}

function updateTimestamp() {
    const now = new Date();
    if (updateTimeSidebar) {
        updateTimeSidebar.innerHTML = now.toLocaleTimeString();
    }
}

async function verifyToken() {
    const token = localStorage.getItem('centreon_auth_token');
    if (!token) {
        window.location.href = 'login.html';
        return false;
    }
    
    try {
        const response = await authFetch(`${API_URL}/auth/verify`);
        const data = await response.json();
        
        if (!data.valid) {
            localStorage.clear();
            window.location.href = 'login.html';
            return false;
        }
        return true;
    } catch (error) {
        console.error('Token verification failed:', error);
        window.location.href = 'login.html';
        return false;
    }
}

function parseDurationToSeconds(durationStr) {
    if (!durationStr || durationStr === 'Unknown') return 0;
    
    let totalSeconds = 0;
    const daysMatch = durationStr.match(/(\d+)d/);
    if (daysMatch) totalSeconds += parseInt(daysMatch[1]) * 86400;
    
    const hoursMatch = durationStr.match(/(\d+)h/);
    if (hoursMatch) totalSeconds += parseInt(hoursMatch[1]) * 3600;
    
    const minutesMatch = durationStr.match(/(\d+)m/);
    if (minutesMatch) totalSeconds += parseInt(minutesMatch[1]) * 60;
    
    const secondsMatch = durationStr.match(/(\d+)s/);
    if (secondsMatch) totalSeconds += parseInt(secondsMatch[1]);
    
    return totalSeconds;
}

function getCurrentServices() {
    let services;
    switch (currentTableType) {
        case 'critical':
            services = [...cachedCriticalServices];
            break;
        case 'warning':
            services = [...cachedWarningServices];
            break;
        case 'unknown':
            services = [...cachedUnknownServices];
            break;
        default:
            services = [...cachedCriticalServices];
    }
    
    // Apply poller filter
    if (currentFilters.poller !== 'all') {
        services = services.filter(s => s.poller === currentFilters.poller);
    }
    
    return services;
}

function sortServices(services) {
    const sorted = [...services];
    
    sorted.sort((a, b) => {
        let valA, valB;
        
        switch (currentSort.column) {
            case 'host':
                valA = a.host.toLowerCase();
                valB = b.host.toLowerCase();
                break;
            case 'service':
                valA = a.service.toLowerCase();
                valB = b.service.toLowerCase();
                break;
            case 'duration':
                valA = parseDurationToSeconds(a.duration);
                valB = parseDurationToSeconds(b.duration);
                break;
            default:
                valA = a.host.toLowerCase();
                valB = b.host.toLowerCase();
        }
        
        if (currentSort.direction === 'asc') {
            return valA > valB ? 1 : -1;
        } else {
            return valA < valB ? 1 : -1;
        }
    });
    
    return sorted;
}

function filterServices(services) {
    if (!services || services.length === 0) return [];
    
    return services.filter(service => {
        if (currentFilters.host && !service.host.toLowerCase().includes(currentFilters.host.toLowerCase())) {
            return false;
        }
        if (currentFilters.service && !service.service.toLowerCase().includes(currentFilters.service.toLowerCase())) {
            return false;
        }
        return true;
    });
}

function renderTable() {
    if (!servicesTableBody) return;
    
    const services = getCurrentServices();
    const filteredServices = filterServices(services);
    
    if (!filteredServices || filteredServices.length === 0) {
        let emptyMessage = '';
        if (currentTableType === 'critical') emptyMessage = 'No critical services found';
        else if (currentTableType === 'warning') emptyMessage = 'No warning services found';
        else emptyMessage = 'No unknown services found';
        
        if (currentFilters.poller !== 'all') {
            emptyMessage += ` for poller: ${currentFilters.poller}`;
        }
        
        servicesTableBody.innerHTML = `<tr><td colspan="4" class="loading-cell">${emptyMessage}</div></tr>`;
        return;
    }
    
    const sortedServices = sortServices(filteredServices);
    
    let html = '';
    for (const service of sortedServices) {
        let output = service.output || '';
        if (output.length > 150) output = output.substring(0, 150) + '...';
        
        const durationSeconds = parseDurationToSeconds(service.duration);
        let durationColor = '#8b949e';
        if (durationSeconds > 86400) durationColor = '#d44a3a';
        else if (durationSeconds > 28800) durationColor = '#ff9830';
        else if (durationSeconds > 3600) durationColor = '#e6edf3';
        
        html += `
            <tr>
                <td class="host-name">${escapeHtml(service.host)}</td>
                <td class="service-name">${escapeHtml(service.service)}</td>
                <td class="service-output" title="${escapeHtml(service.output || '')}">${escapeHtml(output)}</td>
                <td style="color: ${durationColor}; font-family: monospace; white-space: nowrap;">
                    ${escapeHtml(service.duration)}
                </td>
            </tr>
        `;
    }
    servicesTableBody.innerHTML = html;
}

function sortBy(column) {
    if (currentSort.column === column) {
        currentSort.direction = currentSort.direction === 'desc' ? 'asc' : 'desc';
    } else {
        currentSort.column = column;
        currentSort.direction = column === 'duration' ? 'desc' : 'asc';
    }
    renderTable();
}

function initSortListeners() {
    const headers = document.querySelectorAll('.sortable-header');
    headers.forEach(header => {
        header.addEventListener('click', () => {
            const column = header.getAttribute('data-column');
            if (column) sortBy(column);
        });
    });
}

function initFilterListeners() {
    if (searchHostInput) {
        searchHostInput.addEventListener('input', (e) => {
            currentFilters.host = e.target.value;
            renderTable();
        });
    }
    
    if (searchServiceInput) {
        searchServiceInput.addEventListener('input', (e) => {
            currentFilters.service = e.target.value;
            renderTable();
        });
    }
    
    if (pollerFilterSelect) {
        pollerFilterSelect.addEventListener('change', (e) => {
            currentFilters.poller = e.target.value;
            renderTable();
        });
    }
}

function updateActiveCard() {
    document.querySelectorAll('.stat-card').forEach(card => {
        card.classList.remove('active');
    });
    
    if (currentTableType === 'critical') {
        document.querySelector('.stat-card.critical')?.classList.add('active');
        if (sectionTitle) sectionTitle.textContent = 'Critical Services';
    } else if (currentTableType === 'warning') {
        document.querySelector('.stat-card.warning')?.classList.add('active');
        if (sectionTitle) sectionTitle.textContent = 'Warning Services';
    } else if (currentTableType === 'unknown') {
        document.querySelector('.stat-card.unknown')?.classList.add('active');
        if (sectionTitle) sectionTitle.textContent = 'Unknown Services';
    }
}

function showCritical() {
    currentTableType = 'critical';
    updateActiveCard();
    renderTable();
}

function showWarning() {
    currentTableType = 'warning';
    updateActiveCard();
    renderTable();
}

function showUnknown() {
    currentTableType = 'unknown';
    updateActiveCard();
    renderTable();
}

async function fetchCounts() {
    try {
        const response = await authFetch(`${API_URL}/api/all`);
        if (!response.ok) {
            if (response.status === 401) {
                localStorage.clear();
                window.location.href = 'login.html';
            }
            throw new Error('HTTP ' + response.status);
        }
        const data = await response.json();
        
        if (criticalEl) criticalEl.textContent = data.critical;
        if (warningEl) warningEl.textContent = data.warning;
        if (unknownEl) unknownEl.textContent = data.unknown;
        
        return data;
    } catch (error) {
        console.error('Error fetching counts:', error);
        if (criticalEl) criticalEl.textContent = '?';
        return null;
    }
}

async function fetchCriticalServices() {
    try {
        const response = await authFetch(`${API_URL}/api/critical/list`);
        if (!response.ok) {
            if (response.status === 401) {
                localStorage.clear();
                window.location.href = 'login.html';
            }
            throw new Error('HTTP ' + response.status);
        }
        const data = await response.json();
        cachedCriticalServices = data.critical_services || [];
        console.log(`Loaded ${cachedCriticalServices.length} critical services`);
    } catch (error) {
        console.error('Error fetching critical services:', error);
        cachedCriticalServices = [];
    }
}

async function fetchWarningServices() {
    try {
        const response = await authFetch(`${API_URL}/api/warning/list`);
        if (!response.ok) {
            if (response.status === 401) {
                localStorage.clear();
                window.location.href = 'login.html';
            }
            throw new Error('HTTP ' + response.status);
        }
        const data = await response.json();
        cachedWarningServices = data.warning_services || [];
        console.log(`Loaded ${cachedWarningServices.length} warning services`);
    } catch (error) {
        console.error('Error fetching warning services:', error);
        cachedWarningServices = [];
    }
}

async function fetchUnknownServices() {
    try {
        const response = await authFetch(`${API_URL}/api/unknown/list`);
        if (!response.ok) {
            if (response.status === 401) {
                localStorage.clear();
                window.location.href = 'login.html';
            }
            throw new Error('HTTP ' + response.status);
        }
        const data = await response.json();
        cachedUnknownServices = data.unknown_services || [];
        console.log(`Loaded ${cachedUnknownServices.length} unknown services`);
    } catch (error) {
        console.error('Error fetching unknown services:', error);
        cachedUnknownServices = [];
    }
}

function addLogoutButton() {
    const header = document.querySelector('.content-header');
    if (header && !document.getElementById('logoutBtn')) {
        const logoutBtn = document.createElement('button');
        logoutBtn.id = 'logoutBtn';
        logoutBtn.textContent = 'Logout';
        logoutBtn.className = 'logout-btn';
        logoutBtn.style.cssText = 'background-color: #21262d; border: 1px solid #30363d; color: #e6edf3; padding: 8px 16px; border-radius: 6px; margin-left: 12px; cursor: pointer;';
        logoutBtn.onclick = () => {
            authFetch(`${API_URL}/auth/logout`, { method: 'POST' }).finally(() => {
                localStorage.clear();
                window.location.href = 'logout.html';
            });
        };
        
        const refreshBtn = document.querySelector('.refresh-btn');
        if (refreshBtn && refreshBtn.parentNode) {
            refreshBtn.parentNode.appendChild(logoutBtn);
        }
    }
}

function escapeHtml(text) {
    if (!text) return '';
    return text.replace(/[&<>]/g, function(m) {
        if (m === '&') return '&amp;';
        if (m === '<') return '&lt;';
        if (m === '>') return '&gt;';
        return m;
    });
}

async function refreshAll() {
    updateTimestamp();
    await fetchCounts();
    await fetchCriticalServices();
    await fetchWarningServices();
    await fetchUnknownServices();
    renderTable();
}

async function init() {
    const isValid = await verifyToken();
    if (!isValid) return;
    
    updateTimestamp();
    await fetchCounts();
    await fetchCriticalServices();
    await fetchWarningServices();
    await fetchUnknownServices();
    populatePollerDropdown();
    addLogoutButton();
    initSortListeners();
    initFilterListeners();
    updateActiveCard();
    renderTable();
}

window.refreshAll = refreshAll;
window.refreshDashboard = refreshAll;
window.showCritical = showCritical;
window.showWarning = showWarning;
window.showUnknown = showUnknown;

document.addEventListener('DOMContentLoaded', function() {
    if (typeof init === 'function') {
        init();
    }
});
setInterval(refreshAll, 30000);
setInterval(verifyToken, 300000);