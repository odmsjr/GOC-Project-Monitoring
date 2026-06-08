// ============================================================
// LOGS / HISTORY TAB - Mock data for UI development
// ============================================================

let mockLogsData = [];
let filteredLogsData = [];

function generateMockData() {
    const services = [
        { host: "FW-ANKDFWDC001", service: "NETSEC-PALOALTO-INTERFACE STATUS", output: "CRITICAL: Interface 'tunnel.5000' Status: down (admin: up)" },
        { host: "mail.bollore-logistics.com", service: "CERTIFICATE EXPIRATION", output: "Certificate expires in -186 days" },
        { host: "csi-pop.bollore-logistics.com", service: "CERTIFICATE EXPIRATION", output: "Certificate expires in -186 days" },
        { host: "GLSDVLTWIKI001.logistics.corp", service: "CEVA LINUX SWAP MEMORY", output: "CRITICAL: Used: 100.00 %" },
        { host: "SW-NA0473-USCDSWCORE001", service: "CEVA DATACENTER CRC ERROR", output: "CRITICAL: Interface 'port-channel9' Packets Out Error" }
    ];
    
    const baseDate = new Date(2026, 5, 7, 17, 0, 0);
    
    mockLogsData = [];
    
    for (let i = 0; i < services.length; i++) {
        const s = services[i];
        const serviceKey = `${s.host}|${s.service}`;
        
        mockLogsData.push({
            id: `${serviceKey}-critical`,
            host: s.host,
            service: s.service,
            output: s.output,
            status: "critical",
            status_text: "🔴 CRITICAL",
            timestamp: new Date(baseDate.getTime() + i * 60000).toISOString().replace('T', ' ').substring(0, 19)
        });
        
        if (i % 2 === 0) {
            mockLogsData.push({
                id: `${serviceKey}-acknowledged`,
                host: s.host,
                service: s.service,
                output: s.output,
                status: "acknowledged",
                status_text: "🟣 Acknowledged by demesao",
                timestamp: new Date(baseDate.getTime() + i * 60000 + 300000).toISOString().replace('T', ' ').substring(0, 19)
            });
        }
        
        if (i % 3 === 0) {
            mockLogsData.push({
                id: `${serviceKey}-recovered`,
                host: s.host,
                service: s.service,
                output: "Service recovered to OK state",
                status: "recovered",
                status_text: "🟢 Auto-recovered",
                timestamp: new Date(baseDate.getTime() + i * 60000 + 3600000).toISOString().replace('T', ' ').substring(0, 19)
            });
        }
    }
    
    mockLogsData.push({
        id: "warning-1",
        host: "GLPVDLAPP290.logistics.corp",
        service: "CEVA LINUX DISK SPACE /local",
        output: "WARNING: Storage '/local' Usage: 85%",
        status: "warning",
        status_text: "🟠 WARNING",
        timestamp: new Date(baseDate.getTime() + 7200000).toISOString().replace('T', ' ').substring(0, 19)
    });
    
    mockLogsData.push({
        id: "unknown-1",
        host: "unknown-host.logistics.corp",
        service: "UNKNOWN SERVICE",
        output: "UNKNOWN: Could not determine status",
        status: "unknown",
        status_text: "⚪ UNKNOWN",
        timestamp: new Date(baseDate.getTime() + 10800000).toISOString().replace('T', ' ').substring(0, 19)
    });
    
    mockLogsData.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    filteredLogsData = [...mockLogsData];
}

function renderLogsTable() {
    const tbody = document.getElementById('logsTableBody');
    const tableCount = document.getElementById('logsTableCount');
    
    if (!tbody) return;
    
    if (filteredLogsData.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="loading-cell">No history found</div></tr>';
        if (tableCount) tableCount.innerHTML = '0 records';
        return;
    }
    
    let html = '';
    for (const log of filteredLogsData) {
        let statusClass = '';
        switch (log.status) {
            case 'critical': statusClass = 'status-badge-critical'; break;
            case 'warning': statusClass = 'status-badge-warning'; break;
            case 'unknown': statusClass = 'status-badge-unknown'; break;
            case 'acknowledged': statusClass = 'status-badge-acknowledged'; break;
            case 'recovered': statusClass = 'status-badge-recovered'; break;
            default: statusClass = '';
        }
        
        html += `<tr>
            <td class="host-name">${escapeHtml(log.host)}</div>
            <td class="service-name">${escapeHtml(log.service)}</div>
            <td class="service-output" title="${escapeHtml(log.output)}">${escapeHtml(log.output.substring(0, 100))}${log.output.length > 100 ? '...' : ''}</div>
            <td class="status-cell"><span class="status-badge ${statusClass}">${log.status_text}</span></div>
            <td class="timestamp-cell">${escapeHtml(log.timestamp)}</div>
        </tr>`;
    }
    tbody.innerHTML = html;
    if (tableCount) tableCount.innerHTML = `Showing ${filteredLogsData.length} records`;
}

function applyLogsFilters() {
    const searchTerm = document.getElementById('logsSearchInput')?.value.toLowerCase() || '';
    const statusFilter = document.getElementById('logsStatusFilter')?.value || 'all';
    const fromDate = document.getElementById('logsFromDate')?.value;
    const toDate = document.getElementById('logsToDate')?.value;
    
    filteredLogsData = mockLogsData.filter(log => {
        if (searchTerm && !log.host.toLowerCase().includes(searchTerm) && !log.service.toLowerCase().includes(searchTerm)) {
            return false;
        }
        if (statusFilter !== 'all' && log.status !== statusFilter) {
            return false;
        }
        if (fromDate) {
            const logDate = log.timestamp.split(' ')[0];
            if (logDate < fromDate) return false;
        }
        if (toDate) {
            const logDate = log.timestamp.split(' ')[0];
            if (logDate > toDate) return false;
        }
        return true;
    });
    
    filteredLogsData.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    renderLogsTable();
}

function clearLogsFilters() {
    const searchInput = document.getElementById('logsSearchInput');
    const statusSelect = document.getElementById('logsStatusFilter');
    const fromDate = document.getElementById('logsFromDate');
    const toDate = document.getElementById('logsToDate');
    
    if (searchInput) searchInput.value = '';
    if (statusSelect) statusSelect.value = 'all';
    if (fromDate) fromDate.value = '';
    if (toDate) toDate.value = '';
    
    filteredLogsData = [...mockLogsData];
    filteredLogsData.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    renderLogsTable();
}

function escapeHtml(text) {
    if (!text) return '';
    return String(text).replace(/[&<>]/g, function(m) {
        if (m === '&') return '&amp;';
        if (m === '<') return '&lt;';
        if (m === '>') return '&gt;';
        return m;
    });
}

function initLogs() {
    generateMockData();
    applyLogsFilters();
    const updateSpan = document.getElementById('logsLastUpdate');
    if (updateSpan) {
        updateSpan.textContent = `Last update: ${new Date().toLocaleString()}`;
    }
}

window.applyLogsFilters = applyLogsFilters;
window.clearLogsFilters = clearLogsFilters;

initLogs();
