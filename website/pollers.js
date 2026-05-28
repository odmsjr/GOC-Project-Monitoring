// ============================================================
// POLLERS LOGIC - SERVICE STATUS COUNTS PER POLLER
// ============================================================

let cachedPollers = [];

async function fetchPollers() {
    const tbody = document.getElementById('pollersTableBody');
    if (tbody) {
        tbody.innerHTML = '<td><td colspan="5" class="loading-cell">Loading pollers...</div></tr>';
    }
    
    try {
        // Use the global authFetch function from index.html
        const response = await authFetch('/api/pollers/data');
        
        if (response.status === 401) {
            console.error('Unauthorized - redirecting to login');
            localStorage.clear();
            window.location.href = 'login.html';
            return;
        }
        
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        
        const data = await response.json();
        cachedPollers = data.pollers || [];
        renderPollers();
        
    } catch (error) {
        console.error('Error fetching pollers:', error);
        const tbody = document.getElementById('pollersTableBody');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="5" class="loading-cell">Error loading pollers. Make sure proxy is running.</div></tr>';
        }
    }
}

function renderPollers(filterText = '') {
    const tbody = document.getElementById('pollersTableBody');
    if (!tbody) return;
    
    const filter = filterText.toLowerCase();
    const filtered = cachedPollers.filter(p => 
        filter === '' || 
        (p.Poller && p.Poller.toLowerCase().includes(filter))
    );
    
    const countSpan = document.getElementById('tableCount');
    if (countSpan) {
        countSpan.innerHTML = `Showing ${filtered.length} of ${cachedPollers.length} pollers`;
    }
    
    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="loading-cell">No pollers found</div></tr>';
        return;
    }
    
    let html = '';
    for (const p of filtered) {
        // Color coding based on severity
        const criticalClass = p.Critical > 0 ? 'critical-count' : '';
        const warningClass = p.Warning > 0 ? 'warning-count' : '';
        
        html += `<tr>
            <td class="poller-name">${escapeHtml(p.Poller || 'Unknown')}</div>
            <td class="${warningClass}">${escapeHtml(p.Warning || 0)}</div>
            <td class="${criticalClass}">${escapeHtml(p.Critical || 0)}</div>
            <td>${escapeHtml(p.Unknown || 0)}</div>
            <td class="total-count">${escapeHtml(p.Total || 0)}</div>
        </tr>`;
    }
    tbody.innerHTML = html;
}

function setupPollersSearch() {
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => renderPollers(e.target.value));
    }
}

function refreshPollers() {
    fetchPollers();
}

function initPollers() {
    fetchPollers();
    setupPollersSearch();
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

// Make functions global
window.refreshPollers = refreshPollers;
window.initPollers = initPollers;