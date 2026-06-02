// ============================================================
// SLA DATA PAGE LOGIC
// ============================================================

let currentSubmissionId = null;
let currentData = null;
let availableColumns = [];
let submissionsList = [];

// ============================================================
// FETCH SLA DATA FROM API
// ============================================================
async function fetchSLAData(submissionId = null) {
    const container = document.getElementById('slaTableBody');
    if (container) {
        container.innerHTML = '<tr><td colspan="10" class="loading-cell">Loading SLA data...</div></tr>';
    }
    
    try {
        let url = '/api/sla/data';
        if (submissionId && submissionId !== 'latest') {
            url = `/api/sla/data?id=${submissionId}`;
        }
        
        const response = await authFetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        
        const data = await response.json();

        // Debug: Check what data is received
        console.log('SLA Data received:', data);
        console.log('First submission data:', data.submissions?.[0]?.data);
        
        // ============================================================
        // UPDATE STATS SUMMARY CARDS
        // ============================================================
        
        // Calculate total submissions and records
        const totalSubmissions = data.total_submissions || 0;
        let totalRecords = 0;
        let latestDate = 'Never';
        
        if (data.submissions && data.submissions.length > 0) {
            for (const sub of data.submissions) {
                totalRecords += sub.record_count || 0;
            }
            latestDate = data.submissions[0]?.submitted_at?.split(' ')[0] || 'Never';
        }
        
        // ============================================================
        // CALCULATE OVERALL SLA FROM LATEST SUBMISSION
        // ============================================================
        let overallSla = '--';
        if (data.submissions && data.submissions.length > 0) {
            const latest = data.submissions[0];
            let totalCreated = 0;
            let totalResolved = 0;
            for (const record of latest.data) {
                totalCreated += record.created_tickets || 0;
                totalResolved += record.resolved_tickets || 0;
            }
            if (totalCreated > 0) {
                const slaPercent = (totalResolved / totalCreated) * 100;
                overallSla = slaPercent.toFixed(2) + '%';
            }
        }

        // ============================================================
        // UPDATE DOM ELEMENTS
        // ============================================================
        
        // Update summary cards
        document.getElementById('totalRecords').textContent = totalRecords;
        document.getElementById('totalSubmissions').textContent = totalSubmissions;
        document.getElementById('overallSla').textContent = overallSla;

        // Update last update timestamp
        const latestUpdateSpan = document.getElementById('latestUpdateText');
        if (latestUpdateSpan) {
            latestUpdateSpan.textContent = `Last update: ${latestDate}`;
        }


        // Store submissions list globally
        submissionsList = data.submissions || [];

        // ============================================================
        // POPULATE SUBMISSION DROPDOWN (ONLY ONCE)
        // ============================================================
        const select = document.getElementById('submissionSelect');
        if (select && data.submissions && !select.hasAttribute('data-populated')) {
            select.innerHTML = '<option value="latest">Latest</option>';
            select.innerHTML += '<option value="all">All Submissions</option>';
            for (const sub of data.submissions) {
                const date = sub.submitted_at.split(' ')[0];
                select.innerHTML += `<option value="${sub.id}">#${sub.id} - ${date} (${sub.record_count} records)</option>`;
            }
            select.setAttribute('data-populated', 'true');
        }
        
        // Preserve the selected value after refresh
        const currentSelection = select?.value;
        if (currentSelection && select) {
            select.value = currentSelection;
        }
        
        // Display the data in the table
        displaySLAData(data, submissionId);
        
        // Return the data for promise chaining
        return data;
        
    } catch (error) {
        console.error('Error fetching SLA data:', error);
        const container = document.getElementById('slaTableBody');
        if (container) {
            container.innerHTML = '</tr><td colspan="10" class="loading-cell">Error loading SLA data</div></tr>';
        }
    }
}


// ============================================================
// DISPLAY SLA DATA IN TABLE
// ============================================================
function displaySLAData(data, selectedId) {
    // Determine which submission to show
    let submission = null;
    
    if (selectedId && selectedId !== 'latest') {
        submission = data.submissions?.find(s => s.id === parseInt(selectedId));
    } else {
        // Show latest (first in array since sorted by most recent)
        submission = data.submissions?.[0];
    }
    
    currentData = submission;
    currentSubmissionId = submission?.id || null;
    populateAssignedToDropdown({ submissions: [submission] });
    
    const tbody = document.getElementById('slaTableBody');
    const thead = document.getElementById('slaTableHeader');
    
    if (!submission || !submission.data || submission.data.length === 0) {
        if (thead) thead.innerHTML = '<th>No Data</th>';
        if (tbody) tbody.innerHTML = '<tr><td colspan="10" class="loading-cell">No SLA data available. Send data via Postman to /api/sla/data</div></table>';
        document.getElementById('tableCount').innerHTML = 'No records found';
        return;
    }
    
    // Get all unique column names from the data
    const allColumns = new Set();
    for (const record of submission.data) {
        for (const key of Object.keys(record)) {
            allColumns.add(key);
        }
    }
    availableColumns = Array.from(allColumns);
    
    // Build table header
    let headerHtml = '';
    for (const col of availableColumns) {
        headerHtml += `<th>${formatColumnName(col)}</th>`;
    }
    thead.innerHTML = headerHtml;
    
    // Build table body
    let bodyHtml = '';
    for (const record of submission.data) {
        bodyHtml += '<tr>';
        for (const col of availableColumns) {
            let value = record[col];
            if (value === undefined || value === null) value = '-';
            
            // Format numbers
            if (typeof value === 'number') {
                if (Number.isInteger(value)) {
                    value = value.toLocaleString();
                } else {
                    value = value.toFixed(2);
                }
            }
            
            // Center align all cells
            const isNumeric = typeof record[col] === 'number';
            const alignClass = isNumeric ? 'numeric-cell' : '';
            
            // Special formatting for percentages
            if (col.toLowerCase().includes('percentage') || col.toLowerCase().includes('sla')) {
                bodyHtml += `<td class="percentage-cell" style="text-align: center;">${escapeHtml(String(value))}%</td>`;
            } else {
                bodyHtml += `<td style="text-align: center;">${escapeHtml(String(value))}</td>`;
            }
        }
        bodyHtml += '</tr>';
    }
    tbody.innerHTML = bodyHtml;
    
    document.getElementById('tableCount').innerHTML = `Showing ${submission.data.length} records from submission #${submission.id} on ${submission.submitted_at}`;
}

// ============================================================
// FORMAT COLUMN NAME FOR DISPLAY
// ============================================================
function formatColumnName(col) {
    // Convert snake_case or camelCase to Title Case
    return col
        .replace(/_/g, ' ')
        .replace(/([A-Z])/g, ' $1')
        .split(' ')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join(' ')
        .trim();
}

// ============================================================
// FILTER FUNCTIONS
// ============================================================
function applyDateFilter() {
    const fromDate = document.getElementById('fromDateFilter').value;
    const toDate = document.getElementById('toDateFilter').value;
    
    let url = '/api/sla/data';
    const params = [];
    if (fromDate) params.push(`from_date=${fromDate}`);
    if (toDate) params.push(`to_date=${toDate}`);
    if (params.length) url += `?${params.join('&')}`;
    
    authFetch(url)
        .then(r => r.json())
        .then(data => {
            displaySLAData(data, currentSubmissionId);
        })
        .catch(e => console.error('Error filtering:', e));
}

function clearDateFilter() {
    document.getElementById('fromDateFilter').value = '';
    document.getElementById('toDateFilter').value = '';
    fetchSLAData(currentSubmissionId);
}

function loadSubmission() {
    const select = document.getElementById('submissionSelect');
    if (!select) {
        console.error('submissionSelect not found');
        return;
    }
    
    const selectedValue = select.value;
    console.log('Loading submission:', selectedValue);
    
    // Save the current selection before loading new data
    const currentSelection = selectedValue;
    
    if (selectedValue === 'latest') {
        fetchSLAData().then(() => {
            // Restore selection after data loads
            if (select) select.value = currentSelection;
        });
    } else if (selectedValue === 'all') {
        if (typeof fetchAllSubmissions === 'function') {
            fetchAllSubmissions().then(() => {
                if (select) select.value = currentSelection;
            });
        } else {
            console.error('fetchAllSubmissions not defined');
        }
    } else {
        fetchSLAData(selectedValue).then(() => {
            if (select) select.value = currentSelection;
        });
    }
}

function refreshSLAData() {
    fetchSLAData(currentSubmissionId);
}

// ============================================================
// AUTHENTICATED FETCH
// ============================================================
function authFetch(url, options = {}) {
    const token = localStorage.getItem('centreon_auth_token');
    return fetch(url, {
        ...options,
        headers: {
            ...options.headers,
            'Content-Type': 'application/json',
            'X-Auth-Token': token
        }
    });
}

// ============================================================
// HTML ESCAPE HELPER
// ============================================================
function escapeHtml(text) {
    if (!text) return '';
    return String(text).replace(/[&<>]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[m] || m));
}

// ============================================================
// EXTRA FILTERS
// ============================================================

let slaCurrentFilters = {
    assignedTo: 'all',
    ticketId: '',
    breached: 'all'
};

function populateAssignedToDropdown(data) {
    const select = document.getElementById('assignedToFilter');
    if (!select) return;
    
    const submission = data.submissions?.[0];
    if (!submission || !submission.data) return;
    
    const uniqueAssignees = [...new Set(submission.data.map(record => record.assigned_to).filter(name => name))];
    uniqueAssignees.sort();
    
    select.innerHTML = '<option value="all">All</option>';
    for (const name of uniqueAssignees) {
        select.innerHTML += `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`;
    }
}

function applyExtraFilters() {
    slaCurrentFilters.assignedTo = document.getElementById('assignedToFilter')?.value || 'all';
    slaCurrentFilters.ticketId = document.getElementById('ticketIdFilter')?.value || '';
    slaCurrentFilters.breached = document.getElementById('breachedFilter')?.value || 'all';
    
    if (currentData) {
        filterAndDisplayCurrentData();
    }
}

function clearExtraFilters() {
    const assignedToSelect = document.getElementById('assignedToFilter');
    const ticketIdInput = document.getElementById('ticketIdFilter');
    const breachedSelect = document.getElementById('breachedFilter');
    
    if (assignedToSelect) assignedToSelect.value = 'all';
    if (ticketIdInput) ticketIdInput.value = '';
    if (breachedSelect) breachedSelect.value = 'all';
    
    slaCurrentFilters = { assignedTo: 'all', ticketId: '', breached: 'all' };
    
    if (currentData) {
        filterAndDisplayCurrentData();
    }
}

function filterAndDisplayCurrentData() {
    if (!currentData || !currentData.data) return;
    
    let filteredRecords = [...currentData.data];
    
    // Filter by Assigned To
    if (slaCurrentFilters.assignedTo !== 'all') {
        filteredRecords = filteredRecords.filter(record => record.assigned_to === slaCurrentFilters.assignedTo);
    }
    
    // Filter by Ticket ID
    if (slaCurrentFilters.ticketId) {
        const searchTerm = slaCurrentFilters.ticketId.toLowerCase();
        filteredRecords = filteredRecords.filter(record => {
            return Object.values(record).some(value => 
                String(value).toLowerCase().includes(searchTerm)
            );
        });
    }
    
    // Filter by Breached
    if (slaCurrentFilters.breached !== 'all') {
        const isBreached = slaCurrentFilters.breached === 'yes';
        filteredRecords = filteredRecords.filter(record => {
            const breached = record.breached || record.is_breached || record.sla_breached;
            return breached === isBreached;
        });
    }
    
    displayFilteredData(filteredRecords);
}

function displayFilteredData(filteredRecords) {
    const tbody = document.getElementById('slaTableBody');
    const thead = document.getElementById('slaTableHeader');
    
    if (!filteredRecords || filteredRecords.length === 0) {
        if (thead) thead.innerHTML = '<th>No Data</th>';
        if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="loading-cell">No records match the filters</div></tr>';
        document.getElementById('tableCount').innerHTML = '0 records found';
        return;
    }
    
    const allColumns = new Set();
    for (const record of filteredRecords) {
        for (const key of Object.keys(record)) {
            allColumns.add(key);
        }
    }
    availableColumns = Array.from(allColumns);
    
    let headerHtml = '';
    for (const col of availableColumns) {
        headerHtml += `<th>${formatColumnName(col)}</th>`;
    }
    thead.innerHTML = headerHtml;
    
    let bodyHtml = '';
    for (const record of filteredRecords) {
        bodyHtml += '<tr>';
        for (const col of availableColumns) {
            let value = record[col];
            if (value === undefined || value === null) value = '-';
            
            if (typeof value === 'number') {
                if (Number.isInteger(value)) {
                    value = value.toLocaleString();
                } else {
                    value = value.toFixed(2);
                }
            }
            
            if (col.toLowerCase().includes('percentage') || col.toLowerCase().includes('sla')) {
                bodyHtml += `<td class="percentage-cell" style="text-align: center;">${escapeHtml(String(value))}%</div>`;
            } else {
                bodyHtml += `<td style="text-align: center;">${escapeHtml(String(value))}</div>`;
            }
        }
        bodyHtml += '</table>';
    }
    tbody.innerHTML = bodyHtml;
    
    document.getElementById('tableCount').innerHTML = `Showing ${filteredRecords.length} records`;
}


// ============================================================
// FETCH ALL SUBMISSIONS COMBINED
// ============================================================
async function fetchAllSubmissions() {
    const tbody = document.getElementById('slaTableBody');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="10" class="loading-cell">Loading all submissions...</div></tr>';
    }
    
    try {
        const response = await authFetch('/api/sla/data');
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        
        const data = await response.json();
        
        if (!data.submissions || data.submissions.length === 0) {
            displayEmptyState();
            return;
        }
        
        // Combine all submissions into one array
        let allRecords = [];
        let totalCreated = 0;
        let totalResolved = 0;
        
        for (const submission of data.submissions) {
            if (submission.data && submission.data.length > 0) {
                // Add submission ID to each record to track source
                const recordsWithSource = submission.data.map(record => ({
                    ...record,
                    _submission_id: submission.id,
                    _submission_date: submission.submitted_at.split(' ')[0]
                }));
                allRecords = [...allRecords, ...recordsWithSource];
                
                // Calculate totals for overall SLA
                for (const record of submission.data) {
                    totalCreated += record.created_tickets || 0;
                    totalResolved += record.resolved_tickets || 0;
                }
            }
        }
        
        // Update summary cards
        document.getElementById('totalRecords').textContent = allRecords.length;
        document.getElementById('totalSubmissions').textContent = data.submissions.length;
        
        // Calculate overall SLA across all submissions
        if (totalCreated > 0) {
            const overallSla = ((totalResolved / totalCreated) * 100).toFixed(2) + '%';
            document.getElementById('overallSla').textContent = overallSla;
        }
        
        // Update latest update timestamp
        const latestDate = data.submissions[0]?.submitted_at?.split(' ')[0] || 'Never';
        const latestUpdateSpan = document.getElementById('latestUpdateText');
        if (latestUpdateSpan) {
            latestUpdateSpan.textContent = `Last update: ${latestDate}`;
        }
        
        // Display combined data
        displayCombinedData(allRecords);
        
    } catch (error) {
        console.error('Error fetching all submissions:', error);
        const container = document.getElementById('slaTableBody');
        if (container) {
            container.innerHTML = '<tr><td colspan="10" class="loading-cell">Error loading all submissions</div></tr>';
        }
    }
}

function displayCombinedData(records) {
    const tbody = document.getElementById('slaTableBody');
    const thead = document.getElementById('slaTableHeader');
    
    if (!records || records.length === 0) {
        if (thead) thead.innerHTML = '<th>No Data</th>';
        if (tbody) tbody.innerHTML = '<tr><td colspan="10" class="loading-cell">No records found</div></tr>';
        document.getElementById('tableCount').innerHTML = '0 records';
        return;
    }
    
    // Get all unique column names from the data
    const allColumns = new Set();
    for (const record of records) {
        for (const key of Object.keys(record)) {
            if (!key.startsWith('_')) { // Skip internal fields
                allColumns.add(key);
            }
        }
    }
    // Add submission info columns
    allColumns.add('_submission_id');
    allColumns.add('_submission_date');
    
    const columns = Array.from(allColumns);
    
    // Build table header
    let headerHtml = '';
    for (const col of columns) {
        let displayName = col;
        if (col === '_submission_id') displayName = 'Submission ID';
        if (col === '_submission_date') displayName = 'Submission Date';
        headerHtml += `<th>${formatColumnName(displayName)}</th>`;
    }
    thead.innerHTML = headerHtml;
    
    // Build table body
    let bodyHtml = '';
    for (const record of records) {
        bodyHtml += '<tr>';
        for (const col of columns) {
            let value = record[col];
            if (value === undefined || value === null) value = '-';
            
            if (typeof value === 'number') {
                if (Number.isInteger(value)) {
                    value = value.toLocaleString();
                } else {
                    value = value.toFixed(2);
                }
            }
            
            if (col.toLowerCase().includes('percentage') || col.toLowerCase().includes('sla')) {
                bodyHtml += `<td class="percentage-cell" style="text-align: center;">${escapeHtml(String(value))}%</div>`;
            } else {
                bodyHtml += `<td style="text-align: center;">${escapeHtml(String(value))}</div>`;
            }
        }
        bodyHtml += '</tr>';
    }
    tbody.innerHTML = bodyHtml;
    
    document.getElementById('tableCount').innerHTML = `Showing ${records.length} records from all submissions`;
}


// ============================================================
// MAKE FUNCTIONS GLOBAL
// ============================================================
window.fetchSLAData = fetchSLAData;
window.displaySLAData = displaySLAData;
window.refreshSLAData = refreshSLAData;
window.applyDateFilter = applyDateFilter;
window.clearDateFilter = clearDateFilter;
window.loadSubmission = loadSubmission;
window.applyExtraFilters = applyExtraFilters;
window.clearExtraFilters = clearExtraFilters;
window.fetchAllSubmissions = fetchAllSubmissions;