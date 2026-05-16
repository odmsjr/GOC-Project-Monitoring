// Configuration
const API_URL = 'http://192.168.18.134:5000';

// DOM Elements
const criticalEl = document.getElementById('critical');
const warningEl = document.getElementById('warning');
const unknownEl = document.getElementById('unknown');
const okEl = document.getElementById('ok');
const totalEl = document.getElementById('total');
const updateTimeEl = document.getElementById('updateTime');
const servicesTableBody = document.getElementById('servicesTableBody');

// Store raw services data for sorting
let cachedServices = [];

// Current sort state
let currentSort = {
    column: 'duration',  // 'host', 'service', 'duration'
    direction: 'desc'     // 'asc' or 'desc'
};

// Update timestamp
function updateTimestamp() {
    const now = new Date();
    if (updateTimeEl) {
        updateTimeEl.innerHTML = 'Last update: ' + now.toLocaleTimeString();
    }
}

// Format duration from seconds to human readable
function formatDuration(seconds) {
    if (!seconds || seconds < 0) return 'Unknown';
    
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    
    if (days > 0) {
        return `${days}d ${hours % 24}h`;
    } else if (hours > 0) {
        return `${hours}h ${minutes % 60}m`;
    } else if (minutes > 0) {
        return `${minutes}m`;
    } else {
        return `${seconds}s`;
    }
}

// Parse duration string to seconds for sorting
function parseDurationToSeconds(durationStr) {
    if (!durationStr || durationStr === 'Unknown') return 0;
    
    let totalSeconds = 0;
    
    // Match days
    const daysMatch = durationStr.match(/(\d+)d/);
    if (daysMatch) totalSeconds += parseInt(daysMatch[1]) * 86400;
    
    // Match hours
    const hoursMatch = durationStr.match(/(\d+)h/);
    if (hoursMatch) totalSeconds += parseInt(hoursMatch[1]) * 3600;
    
    // Match minutes
    const minutesMatch = durationStr.match(/(\d+)m/);
    if (minutesMatch) totalSeconds += parseInt(minutesMatch[1]) * 60;
    
    // Match seconds
    const secondsMatch = durationStr.match(/(\d+)s/);
    if (secondsMatch) totalSeconds += parseInt(secondsMatch[1]);
    
    return totalSeconds;
}

// Sort services based on current column and direction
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

// Render the table with current sort
function renderTable(services) {
    if (!servicesTableBody) return;
    
    if (!services || services.length === 0) {
        servicesTableBody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:40px;">✅ No critical services found</td></tr>';
        return;
    }
    
    // Sort services
    const sortedServices = sortServices(services);
    
    let html = '';
    for (const service of sortedServices) {
        let output = service.output || '';
        if (output.length > 100) output = output.substring(0, 100) + '...';
        
        // Determine color based on duration severity
        const durationSeconds = parseDurationToSeconds(service.duration);
        let durationColor = '#aaa';
        if (durationSeconds > 86400) durationColor = '#ff4444';      // > 24 hours
        else if (durationSeconds > 28800) durationColor = '#ff8844'; // > 8 hours
        else if (durationSeconds > 3600) durationColor = '#ffaa44';  // > 1 hour
        
        // Add arrow indicator for duration column
        let durationDisplay = service.duration;
        if (currentSort.column === 'duration') {
            durationDisplay = (currentSort.direction === 'desc' ? '▼ ' : '▲ ') + durationDisplay;
        }
        
        html += `
            <tr>
                <td class="host-name">${escapeHtml(service.host)}</td>
                <td class="service-name">${escapeHtml(service.service)}</td>
                <td class="service-output" title="${escapeHtml(service.output || '')}">${escapeHtml(output)}</td>
                <td style="color: ${durationColor}; font-family: monospace; white-space: nowrap;">
                    ${escapeHtml(durationDisplay)}
                </td>
            </tr>
        `;
    }
    servicesTableBody.innerHTML = html;
}

// Sort by column
function sortBy(column) {
    if (currentSort.column === column) {
        // Toggle direction
        currentSort.direction = currentSort.direction === 'desc' ? 'asc' : 'desc';
    } else {
        // New column, default to descending for duration, ascending for others
        currentSort.column = column;
        currentSort.direction = column === 'duration' ? 'desc' : 'asc';
    }
    
    // Update table headers to show sort indicator
    updateSortIndicators();
    
    // Re-render with new sort
    renderTable(cachedServices);
}

// Update sort indicators on table headers
function updateSortIndicators() {
    const headers = document.querySelectorAll('.sortable-header');
    headers.forEach(header => {
        const column = header.getAttribute('data-column');
        if (column === currentSort.column) {
            header.classList.add('active');
            header.setAttribute('data-direction', currentSort.direction);
        } else {
            header.classList.remove('active');
            header.setAttribute('data-direction', '');
        }
    });
}

// Fetch all counts
async function fetchCounts() {
    try {
        const response = await fetch(`${API_URL}/api/all`);
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const data = await response.json();
        
        if (criticalEl) criticalEl.textContent = data.critical;
        if (warningEl) warningEl.textContent = data.warning;
        if (unknownEl) unknownEl.textContent = data.unknown;
        if (okEl) okEl.textContent = data.ok;
        if (totalEl) totalEl.textContent = data.total;
        
        return data;
    } catch (error) {
        console.error('Error fetching counts:', error);
        if (criticalEl) criticalEl.textContent = '?';
        return null;
    }
}

// Fetch critical services list with duration
async function fetchCriticalServices() {
    try {
        const response = await fetch(`${API_URL}/api/critical/list`);
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const data = await response.json();
        
        if (!data.critical_services || data.critical_services.length === 0) {
            cachedServices = [];
            renderTable([]);
            return;
        }
        
        // Store raw services for sorting
        cachedServices = data.critical_services;
        
        // Render with current sort
        renderTable(cachedServices);
        
    } catch (error) {
        console.error('Error fetching services:', error);
        if (servicesTableBody) {
            servicesTableBody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:40px; color:#ff6b6b;">❌ Error loading services. Make sure proxy is running.</td></tr>';
        }
    }
}

// Helper: Escape HTML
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
}

// Add sort event listeners after DOM loads
function initSortListeners() {
    const headers = document.querySelectorAll('.sortable-header');
    headers.forEach(header => {
        header.addEventListener('click', () => {
            const column = header.getAttribute('data-column');
            sortBy(column);
        });
    });
}

// Auto-refresh every 30 seconds
refreshAll();
setInterval(refreshAll, 30000);

// Initialize sort listeners when page loads
document.addEventListener('DOMContentLoaded', initSortListeners);