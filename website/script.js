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

// Poller Grid Elements
const pollerGrid = document.getElementById('pollerGrid');  


// Store raw services data for each type
let cachedCriticalServices = [];
let cachedWarningServices = [];
let cachedUnknownServices = [];

// Current active table type
let currentTableType = 'critical'; // 'critical', 'warning', 'unknown'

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

// Poller data and state
let pollerData = [];
let currentPollerFilter = 'all';
let pollerGridCollapsed = false;

// Update timestamp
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

// Get current services based on active table type and apply poller filter
function getCurrentServices() {
    let services;
    switch (currentTableType) {
        case 'critical':
            services = cachedCriticalServices;
            break;
        case 'warning':
            services = cachedWarningServices;
            break;
        case 'unknown':
            services = cachedUnknownServices;
            break;
        default:
            services = cachedCriticalServices;
    }
    
    // Apply poller filter if selected
    if (currentPollerFilter !== 'all') {
        services = services.filter(service => {
            const servicePoller = service.poller || '';
            return servicePoller === currentPollerFilter;
        });
    }
    
    return services;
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

// Filter services based on search criteria
function filterServices(services) {
    if (!services || services.length === 0) return [];
    
    return services.filter(service => {
        // Filter by host name
        if (currentFilters.host && !service.host.toLowerCase().includes(currentFilters.host.toLowerCase())) {
            return false;
        }
        
        // Filter by service name
        if (currentFilters.service && !service.service.toLowerCase().includes(currentFilters.service.toLowerCase())) {
            return false;
        }
        
        // Filter by poller (if not 'all')
        if (currentFilters.poller !== 'all') {
            const servicePoller = service.poller || '';
            if (!servicePoller.includes(currentFilters.poller)) {
                return false;
            }
        }
        
        return true;
    });
}

// Render table with current filters and sort
function renderTable() {
    if (!servicesTableBody) return;
    
    const services = getCurrentServices();
    const filteredServices = filterServices(services);
    
    if (!filteredServices || filteredServices.length === 0) {
        let emptyMessage = '';
        if (currentTableType === 'critical') emptyMessage = 'No critical services found';
        else if (currentTableType === 'warning') emptyMessage = 'No warning services found';
        else emptyMessage = 'No unknown services found';
        
        servicesTableBody.innerHTML = `</td><td colspan="4" class="loading-cell">${emptyMessage}</td></tr>`;
        return;
    }
    
    // Sort filtered services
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

// Sort by column
function sortBy(column) {
    if (currentSort.column === column) {
        currentSort.direction = currentSort.direction === 'desc' ? 'asc' : 'desc';
    } else {
        currentSort.column = column;
        currentSort.direction = column === 'duration' ? 'desc' : 'asc';
    }
    
    renderTable();
}

// Initialize filter event listeners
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
    
    // ADD THIS POLLER LISTENER
    if (pollerFilterSelect) {
        pollerFilterSelect.addEventListener('change', (e) => {
            currentFilters.poller = e.target.value;
            renderTable();
        });
    }
}

// Initialize sort event listeners
function initSortListeners() {
    const headers = document.querySelectorAll('.sortable-header');
    headers.forEach(header => {
        header.addEventListener('click', () => {
            const column = header.getAttribute('data-column');
            if (column) sortBy(column);
        });
    });
}

// Update active card highlight
function updateActiveCard() {
    // Remove active class from all cards
    document.querySelectorAll('.stat-card').forEach(card => {
        card.classList.remove('active');
    });
    
    // Add active class to current card and update title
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

// Show Critical services
function showCritical() {
    currentTableType = 'critical';
    updateActiveCard();
    renderTable();
}

// Show Warning services
function showWarning() {
    currentTableType = 'warning';
    updateActiveCard();
    renderTable();
}

// Show Unknown services
function showUnknown() {
    currentTableType = 'unknown';
    updateActiveCard();
    renderTable();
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
        
        return data;
    } catch (error) {
        console.error('Error fetching counts:', error);
        if (criticalEl) criticalEl.textContent = '?';
        return null;
    }
}

// Fetch Critical services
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
    } catch (error) {
        console.error('Error fetching critical services:', error);
        cachedCriticalServices = [];
    }
}

// Fetch Warning services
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
    } catch (error) {
        console.error('Error fetching warning services:', error);
        cachedWarningServices = [];
    }
}

// Fetch Unknown services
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
    } catch (error) {
        console.error('Error fetching unknown services:', error);
        cachedUnknownServices = [];
    }
}

// Toggle poller summary collapse/expand
function togglePollerSummary() {
    const pollerGrid = document.getElementById('pollerGrid');
    const collapseBtn = document.querySelector('.collapse-btn');
    
    if (pollerGrid.classList.contains('collapsed')) {
        pollerGrid.classList.remove('collapsed');
        if (collapseBtn) collapseBtn.textContent = '−';
    } else {
        pollerGrid.classList.add('collapsed');
        if (collapseBtn) collapseBtn.textContent = '+';
    }
}

// Fetch poller summary data
async function fetchPollerSummary() {
    try {
        const response = await authFetch(`${API_URL}/api/poller/summary`);
        if (!response.ok) {
            if (response.status === 401) {
                localStorage.clear();
                window.location.href = 'login.html';
            }
            throw new Error('HTTP ' + response.status);
        }
        const data = await response.json();
        pollerData = data.pollers || [];
        renderPollerGrid();
        return data;
    } catch (error) {
        console.error('Error fetching poller summary:', error);
        if (pollerGrid) {
            pollerGrid.innerHTML = '<div class="loading-poller">❌ Error loading poller data</div>';
        }
        return null;
    }
}

// Render poller cards
function renderPollerGrid() {
    if (!pollerGrid) return;
    
    if (!pollerData || pollerData.length === 0) {
        pollerGrid.innerHTML = '<div class="loading-poller">No poller data available</div>';
        return;
    }
    
    let html = '';
    
    // Add "All Pollers" card first
    let totalCritical = pollerData.reduce((sum, p) => sum + p.critical, 0);
    let totalWarning = pollerData.reduce((sum, p) => sum + p.warning, 0);
    let totalUnknown = pollerData.reduce((sum, p) => sum + p.unknown, 0);
    
    html += `
        <div class="poller-card ${currentPollerFilter === 'all' ? 'active' : ''}" onclick="selectPoller('all')">
            <div class="poller-name">📊 ALL POLLERS</div>
            <div class="poller-stats">
                <span class="poller-critical">🔴 ${totalCritical}</span>
                <span class="poller-warning">🟠 ${totalWarning}</span>
                <span class="poller-unknown">⚪ ${totalUnknown}</span>
            </div>
        </div>
    `;
    
    // Add individual poller cards
    for (const poller of pollerData) {
        const isActive = currentPollerFilter === poller.name;
        html += `
            <div class="poller-card ${isActive ? 'active' : ''}" onclick="selectPoller('${escapeHtml(poller.name)}')">\n                <div class="poller-name">📡 ${escapeHtml(poller.name)}</div>
                <div class="poller-stats">
                    <span class="poller-critical">🔴 ${poller.critical}</span>
                    <span class="poller-warning">🟠 ${poller.warning}</span>
                    <span class="poller-unknown">⚪ ${poller.unknown}</span>
                </div>
            </div>
        `;
    }
    
    pollerGrid.innerHTML = html;
}

// Select a poller to filter
function selectPoller(pollerName) {
    if (currentPollerFilter === pollerName) {
        // If clicking the same poller, clear filter
        currentPollerFilter = 'all';
    } else {
        currentPollerFilter = pollerName;
    }
    
    // Update UI to show active card
    renderPollerGrid();
    
    // Apply filter to current table
    renderTable();
}

// Add logout button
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

// Refresh all data
async function refreshAll() {
    updateTimestamp();
    await fetchCounts();
    await fetchCriticalServices();
    await fetchWarningServices();
    await fetchUnknownServices();
    renderTable();
}

// Initialize dashboard
async function init() {
    const isValid = await verifyToken();
    if (!isValid) return;
    
    updateTimestamp();
    await fetchCounts();
    await fetchCriticalServices();
    await fetchWarningServices();
    await fetchUnknownServices();
    addLogoutButton();
    initSortListeners();
    initFilterListeners();
    updateActiveCard();
    renderTable();
}

// Make functions available globally
window.refreshAll = refreshAll;
window.showCritical = showCritical;
window.showWarning = showWarning;
window.showUnknown = showUnknown;

// Start the dashboard
init();
setInterval(refreshAll, 30000);
setInterval(verifyToken, 300000);