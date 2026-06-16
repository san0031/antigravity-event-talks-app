// State Management
let flatUpdates = []; // Flattened list of updates with parent entry metadata
let selectedUpdates = new Set(); // Set of currently selected update IDs
let currentFilter = 'all';
let searchQuery = '';

// DOM Elements
const updatesContainer = document.getElementById('updates-container');
const searchInput = document.getElementById('search-input');
const clearSearchBtn = document.getElementById('clear-search-btn');
const typeFilters = document.getElementById('type-filters');
const refreshBtn = document.getElementById('refresh-btn');
const syncStatusText = document.getElementById('sync-status');
const emptyState = document.getElementById('empty-state');
const resetFiltersBtn = document.getElementById('reset-filters-btn');

// Selection Drawer Elements
const selectionDrawer = document.getElementById('selection-drawer');
const selectionCountText = document.getElementById('selection-count');
const clearSelectionBtn = document.getElementById('clear-selection-btn');
const tweetSelectionBtn = document.getElementById('tweet-selection-btn');

// Modal Composer Elements
const composerModal = document.getElementById('composer-modal');
const tweetTextarea = document.getElementById('tweet-textarea');
const charCounter = document.getElementById('char-counter');
const progressRingCircle = document.getElementById('progress-ring-circle');
const tweetLinkPreview = document.getElementById('tweet-link-preview');
const tweetPreviewTitle = document.getElementById('tweet-preview-title');
const publishTweetBtn = document.getElementById('publish-tweet-btn');
const closeComposerBtn = document.getElementById('close-composer-btn');
const cancelComposerBtn = document.getElementById('cancel-composer-btn');
const tagPills = document.querySelectorAll('.tag-pill');

// Progress Ring Configuration
const ringRadius = 14;
const ringCircumference = 2 * Math.PI * ringRadius;
if (progressRingCircle) {
    progressRingCircle.style.strokeDasharray = `${ringCircumference} ${ringCircumference}`;
    progressRingCircle.style.strokeDashoffset = ringCircumference;
}

// App Initialization
document.addEventListener('DOMContentLoaded', () => {
    fetchReleases();
    setupEventListeners();
});

// Event Listeners Configuration
function setupEventListeners() {
    // Refresh feed
    refreshBtn.addEventListener('click', () => fetchReleases(true));

    // Live filtering and search
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.trim().toLowerCase();
        clearSearchBtn.style.display = searchQuery ? 'block' : 'none';
        renderUpdates();
    });

    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        searchInput.focus();
        renderUpdates();
    });

    // Tag category filter pills
    typeFilters.addEventListener('click', (e) => {
        if (e.target.classList.contains('filter-chip')) {
            document.querySelectorAll('.filter-chip').forEach(chip => chip.classList.remove('active'));
            e.target.classList.add('active');
            currentFilter = e.target.dataset.type;
            renderUpdates();
        }
    });

    // Reset Filters button
    resetFiltersBtn.addEventListener('click', resetFilters);

    // Selection Drawer actions
    clearSelectionBtn.addEventListener('click', clearSelection);
    tweetSelectionBtn.addEventListener('click', openComposerWithSelected);

    // Modal Composer actions
    closeComposerBtn.addEventListener('click', closeComposer);
    cancelComposerBtn.addEventListener('click', closeComposer);
    tweetTextarea.addEventListener('input', updateCharCounter);
    
    // Hashtag helpers
    tagPills.forEach(pill => {
        pill.addEventListener('click', () => {
            const tag = pill.dataset.tag;
            insertTextAtCursor(tweetTextarea, ` ${tag} `);
            updateCharCounter();
        });
    });

    // Publish tweet
    publishTweetBtn.addEventListener('click', publishTweet);

    // Close modal on background click
    composerModal.addEventListener('click', (e) => {
        if (e.target === composerModal) {
            closeComposer();
        }
    });
}

// Fetch Release Notes from Flask API
async function fetchReleases(isManualRefresh = false) {
    showLoadingState();
    
    try {
        const response = await fetch('/api/releases');
        if (!response.ok) {
            throw new Error(`Server returned HTTP ${response.status}`);
        }
        
        const res = await response.json();
        
        if (res.status === 'success') {
            processReleases(res.data);
            updateSyncStatus();
        } else {
            throw new Error(res.message || 'Unknown server error');
        }
    } catch (err) {
        console.error('Error fetching release notes:', err);
        showErrorToast(err.message);
        hideLoadingState();
    }
}

// Transform / Flat-map backend data for frontend rendering
function processReleases(data) {
    flatUpdates = [];
    
    data.forEach(entry => {
        const { date, updated, link, updates } = entry;
        updates.forEach(update => {
            flatUpdates.push({
                ...update,
                date,
                updated,
                link
            });
        });
    });

    renderUpdates();
}

// Render filtered card list to DOM
function renderUpdates() {
    updatesContainer.innerHTML = '';
    
    // Apply search filter and category filter
    const filtered = flatUpdates.filter(update => {
        const matchesFilter = currentFilter === 'all' || update.type === currentFilter;
        const matchesSearch = !searchQuery || 
            update.body.toLowerCase().includes(searchQuery) || 
            update.type.toLowerCase().includes(searchQuery) ||
            update.date.toLowerCase().includes(searchQuery);
            
        return matchesFilter && matchesSearch;
    });

    if (filtered.length === 0) {
        updatesContainer.style.display = 'none';
        emptyState.style.display = 'flex';
        return;
    }

    updatesContainer.style.display = 'grid';
    emptyState.style.display = 'none';

    // Build card elements
    filtered.forEach(update => {
        const card = document.createElement('div');
        const isSelected = selectedUpdates.has(update.id);
        
        card.className = `release-card ${isSelected ? 'selected' : ''}`;
        card.dataset.id = update.id;
        
        // Custom badge class matching type
        const badgeClass = `badge-${update.type.toLowerCase()}`;
        
        card.innerHTML = `
            <div class="card-header">
                <span class="badge ${badgeClass}">${update.type}</span>
                <span class="card-date">${update.date}</span>
            </div>
            <div class="card-body">
                ${update.body}
            </div>
            <div class="card-footer">
                <a href="${update.link}" class="card-source-link" target="_blank" rel="noopener noreferrer">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                        <polyline points="15 3 21 3 21 9"></polyline>
                        <line x1="10" y1="14" x2="21" y2="3"></line>
                    </svg>
                    <span>View Docs</span>
                </a>
                <button class="tweet-shortcut-btn" title="Tweet about this update">
                    <svg viewBox="0 0 24 24" fill="currentColor">
                        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                    </svg>
                </button>
            </div>
        `;

        // Card Selection Event
        card.addEventListener('click', (e) => {
            // Prevent selection trigger when user clicks on source link or quick tweet button
            if (e.target.closest('a') || e.target.closest('.tweet-shortcut-btn')) {
                return;
            }
            toggleSelection(update.id);
        });

        // Quick Tweet button handler
        const quickTweetBtn = card.querySelector('.tweet-shortcut-btn');
        quickTweetBtn.addEventListener('click', () => {
            openComposerWithSingle(update);
        });

        updatesContainer.appendChild(card);
    });
}

// Toggle Selection logic
function toggleSelection(id) {
    if (selectedUpdates.has(id)) {
        selectedUpdates.delete(id);
    } else {
        selectedUpdates.add(id);
    }
    
    // Toggle active state in UI
    const card = document.querySelector(`.release-card[data-id="${id}"]`);
    if (card) {
        card.classList.toggle('selected');
    }
    
    updateSelectionDrawer();
}

// Update floating drawer display
function updateSelectionDrawer() {
    const count = selectedUpdates.size;
    selectionCountText.textContent = `${count} Update${count !== 1 ? 's' : ''} Selected`;
    
    if (count > 0) {
        selectionDrawer.classList.add('visible');
    } else {
        selectionDrawer.classList.remove('visible');
    }
}

// Clear Selection helper
function clearSelection() {
    selectedUpdates.clear();
    document.querySelectorAll('.release-card.selected').forEach(card => {
        card.classList.remove('selected');
    });
    updateSelectionDrawer();
}

// Reset filter configuration
function resetFilters() {
    searchInput.value = '';
    searchQuery = '';
    clearSearchBtn.style.display = 'none';
    
    document.querySelectorAll('.filter-chip').forEach(chip => chip.classList.remove('active'));
    document.querySelector('.filter-chip[data-type="all"]').classList.add('active');
    currentFilter = 'all';
    
    renderUpdates();
}

// Text Helper to strip HTML and extract clean text
function cleanHtml(html) {
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = html;
    
    // Preserve breaks or list item spaces
    tempDiv.querySelectorAll('li').forEach(li => {
        li.prepend('• ');
        li.append('\n');
    });
    tempDiv.querySelectorAll('p').forEach(p => {
        p.append('\n\n');
    });
    tempDiv.querySelectorAll('h3').forEach(h3 => {
        h3.append(': ');
    });
    
    let text = tempDiv.textContent || tempDiv.innerText || '';
    
    // Clean multiple spaces and trailing breaks
    text = text.replace(/\n{3,}/g, '\n\n').trim();
    return text;
}

// Build standard tweet template
function formatTweetText(update, textLimit = 280) {
    const cleanBody = cleanHtml(update.body);
    const dateStr = update.date;
    const typeStr = update.type;
    
    // Structure:
    // "BigQuery Update [Feature - Jun 15]: Using Gemini Cloud Assist..."
    // "Link: [Url] #BigQuery #GoogleCloud"
    const prefix = `BigQuery ${typeStr} (${dateStr}): `;
    const hashtags = ` #BigQuery #GoogleCloud`;
    
    // Note: Twitter counts any URL as 23 characters (t.co wrap)
    const twitterLinkCost = 23;
    const spacing = 2; // Spaces and newlines between parts
    
    // Calculate space left for description body
    // Total cost of formatting:
    const formatCost = prefix.length + hashtags.length + twitterLinkCost + spacing;
    const maxBodyLength = textLimit - formatCost;
    
    let bodyText = cleanBody;
    if (bodyText.length > maxBodyLength) {
        bodyText = bodyText.substring(0, maxBodyLength - 3) + '...';
    }
    
    return `${prefix}"${bodyText}"\n${update.link}${hashtags}`;
}

// Generate combined tweet for multi-selection
function formatCombinedTweetText(updatesList, textLimit = 280) {
    if (updatesList.length === 1) {
        return formatTweetText(updatesList[0], textLimit);
    }
    
    const header = `Latest #BigQuery Updates (${updatesList.length} items):\n\n`;
    const hashtags = `\n#GoogleCloud #GCP`;
    const twitterLinkCost = 23;
    const footerLink = `\nRef: `;
    
    // Calculate static character cost
    const formatCost = header.length + hashtags.length + footerLink.length + twitterLinkCost;
    let maxBodyLength = textLimit - formatCost;
    
    let listContent = '';
    updatesList.forEach((update, idx) => {
        const itemPrefix = `${idx + 1}. [${update.type}] `;
        const cleanBody = cleanHtml(update.body).replace(/\n/g, ' '); // Inline multiple lines
        listContent += `${itemPrefix}${cleanBody}\n`;
    });
    
    if (listContent.length > maxBodyLength) {
        // Truncate list content elegantly
        listContent = listContent.substring(0, maxBodyLength - 4) + '...\n';
    }
    
    // Use the link of the first selected update or the overall release list docs
    const primaryLink = updatesList[0].link;
    
    return `${header}${listContent}${footerLink}${primaryLink}${hashtags}`;
}

// Open Tweet Composer with a Single Card Details
function openComposerWithSingle(update) {
    const tweetText = formatTweetText(update);
    tweetTextarea.value = tweetText;
    
    // Set up Link Preview
    tweetLinkPreview.style.display = 'flex';
    tweetPreviewTitle.textContent = `${update.type} - ${update.date} Update`;
    
    openComposer();
}

// Open Tweet Composer with Multi-Selection
function openComposerWithSelected() {
    const selectedList = flatUpdates.filter(u => selectedUpdates.has(u.id));
    if (selectedList.length === 0) return;
    
    const tweetText = formatCombinedTweetText(selectedList);
    tweetTextarea.value = tweetText;
    
    // Set up Link Preview
    tweetLinkPreview.style.display = 'flex';
    tweetPreviewTitle.textContent = `Combined BigQuery Release Notes (${selectedList.length} updates)`;
    
    openComposer();
}

// Modal open/close actions
function openComposer() {
    composerModal.style.display = 'flex';
    setTimeout(() => {
        composerModal.classList.add('open');
        tweetTextarea.focus();
        updateCharCounter();
    }, 10);
}

function closeComposer() {
    composerModal.classList.remove('open');
    setTimeout(() => {
        composerModal.style.display = 'none';
    }, 300);
}

// Character Limit & Progress Ring Calculations
function updateCharCounter() {
    const text = tweetTextarea.value;
    
    // Standard character count logic
    // In actual twitter client, links count as 23 characters regardless of real length
    // Let's implement this calculation for a precise indicator!
    const urlPattern = /https?:\/\/[^\s]+/g;
    const urls = text.match(urlPattern) || [];
    
    let calculatedLength = text.length;
    urls.forEach(url => {
        calculatedLength = calculatedLength - url.length + 23;
    });
    
    const limit = 280;
    const remaining = limit - calculatedLength;
    
    charCounter.textContent = remaining;
    
    // Styling states based on remaining budget
    charCounter.className = 'char-counter';
    if (remaining <= 20 && remaining >= 0) {
        charCounter.classList.add('warning');
    } else if (remaining < 0) {
        charCounter.classList.add('danger');
    }
    
    // Progress Ring styling
    const percent = Math.min(100, Math.max(0, (calculatedLength / limit) * 100));
    const offset = ringCircumference - (percent / 100) * ringCircumference;
    
    if (progressRingCircle) {
        progressRingCircle.style.strokeDashoffset = offset;
        
        if (remaining < 0) {
            progressRingCircle.style.stroke = '#ef4444'; // Red
        } else if (remaining <= 20) {
            progressRingCircle.style.stroke = '#f59e0b'; // Amber
        } else {
            progressRingCircle.style.stroke = '#3b82f6'; // Blue
        }
    }
    
    // Disable submit button if empty or over-limit
    publishTweetBtn.disabled = calculatedLength === 0 || remaining < 0;
}

// Text Helper to insert hashtags/characters at cursor
function insertTextAtCursor(textarea, text) {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const val = textarea.value;
    textarea.value = val.substring(0, start) + text + val.substring(end);
    textarea.selectionStart = textarea.selectionEnd = start + text.length;
    textarea.focus();
}

// Publish Tweet trigger (opens Twitter Web Intent)
function publishTweet() {
    const text = tweetTextarea.value;
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    
    closeComposer();
    clearSelection();
}

// Sync Timestamp update
function updateSyncStatus() {
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    syncStatusText.textContent = `Last Synced: ${timeStr}`;
}

// Toast message/Alert wrapper
function showErrorToast(message) {
    alert(`Error: ${message}`);
}

// UI State loaders
function showLoadingState() {
    refreshBtn.classList.add('loading');
    refreshBtn.disabled = true;
    updatesContainer.innerHTML = '';
    emptyState.style.display = 'none';
    
    // Add skeletons
    for (let i = 0; i < 6; i++) {
        const skeleton = document.createElement('div');
        skeleton.className = 'skeleton-card';
        updatesContainer.appendChild(skeleton);
    }
    updatesContainer.style.display = 'grid';
}

function hideLoadingState() {
    refreshBtn.classList.remove('loading');
    refreshBtn.disabled = false;
}
