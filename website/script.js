// Configuration
const API_URL = 'http://192.168.2.153:5000';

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
        return Promise.reject('No token'); // ✅ Correct!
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
const okEl = document.getElementById('ok');
const totalEl = document.getElementById('total');
const servicesTableBody = document.getElementById('servicesTableBody');
const serviceCountEl = document.getElementById('serviceCount');
const updateTimeSidebar = document.getElementById('updateTimeSidebar');

// Store raw services data for sorting
let cachedServices = [];

// Current sort state (default: duration desc)
let currentSort = {
    column: 'duration',
    direction: 'desc'
};

// Update timestamp in sidebar
function updateTimestamp() {
    const now = new Date();
    if (updateTimeSidebar) {
        updateTimeSidebar.innerHTML = now.toLocaleTimeString();
    }
}

// Verify token is still valid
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

// Parse duration to seconds for sorting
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

// Sort services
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

// Render table
function renderTable(services) {
    if (!servicesTableBody) return;
    
    if (!services || services.length === 0) {
        servicesTableBody.innerHTML = '<tr><td colspan="4" class="loading-cell">No critical services found</td></tr>';
        if (serviceCountEl) serviceCountEl.textContent = '0';
        return;
    }
    
    if (serviceCountEl) serviceCountEl.textContent = services.length;
    
    const sortedServices = sortServices(services);
    
    let html = '';
    for (const service of sortedServices) {
        let output = service.output || '';
        if (output.length > 100) output = output.substring(0, 100) + '...';
        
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
                <td style="color: ${durationColor}; font-family: monospace;">
                    ${escapeHtml(service.duration)}
                </td>
            </tr>
        `;
    }
    servicesTableBody.innerHTML = html;
}

// Sort by column
function sortBy(column) {
    if (currentSort.column === column) {
        currentSort.direction = currentSort.direction === 'desc' ? 'asc' : 'desc';
    } else {
        currentSort.column = column;
        currentSort.direction = column === 'duration' ? 'desc' : 'asc';
    }
    
    renderTable(cachedServices);
}

// Add sort event listeners
function initSortListeners() {
    const headers = document.querySelectorAll('.sortable-header');
    headers.forEach(header => {
        header.addEventListener('click', () => {
            const column = header.getAttribute('data-column');
            if (column) sortBy(column);
        });
    });
}

// Fetch counts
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
        if (okEl) okEl.textContent = data.ok;
        if (totalEl) totalEl.textContent = data.total;
        
        // Update service count badge to match card
        if (serviceCountEl) serviceCountEl.textContent = data.critical;
        
        return data;
    } catch (error) {
        console.error('Error fetching counts:', error);
        if (criticalEl) criticalEl.textContent = '?';
        return null;
    }
}

// Fetch critical services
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
        
        cachedServices = data.critical_services || [];
        renderTable(cachedServices);
        
    } catch (error) {
        console.error('Error fetching services:', error);
        if (servicesTableBody) {
            servicesTableBody.innerHTML = '<tr><td colspan="4" class="loading-cell">Error loading services</td></tr>';
        }
    }
}

// Add logout button to dashboard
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

// Escape HTML
function escapeHtml(text) {
    if (!text) return '';
    return text.replace(/[&<>]/g, function(m) {
        if (m === '&') return '&amp;';
        if (m === '<') return '&lt;';
        if (m === '>') return '&gt;';
        return m;
    });
}

// Refresh all
async function refreshAll() {
    updateTimestamp();
    await fetchCounts();
    await fetchCriticalServices();
}

// Initialize
async function init() {
    const isValid = await verifyToken();
    if (!isValid) return;
    
    updateTimestamp();
    await fetchCounts();
    await fetchCriticalServices();
    addLogoutButton();
    initSortListeners();
}

init();
setInterval(refreshAll, 30000);
setInterval(verifyToken, 300000);