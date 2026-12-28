// ===== Firebase Config =====
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-app.js";
import { getDatabase, ref, push, set, update, remove, onValue, get } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-database.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import { downloadAiExport } from './ai-export.js';

const firebaseConfig = {
    apiKey: "AIzaSyB9xbxS4TTADWrs1oxT5ZbImiK0rtOgHpc",
    authDomain: "one-to-ten-92b88.firebaseapp.com",
    databaseURL: "https://one-to-ten-92b88-default-rtdb.firebaseio.com",
    projectId: "one-to-ten-92b88",
    storageBucket: "one-to-ten-92b88.firebasestorage.app",
    messagingSenderId: "529395513518",
    appId: "1:529395513518:web:5832a4804f09a0d78b953f",
    measurementId: "G-R9Y96743YQ"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const auth = getAuth(app);
let reviewsRef = null;
let reviewsListener = null;

// ===== Auth State =====
let currentUser = null;

onAuthStateChanged(auth, (user) => {
    currentUser = user;
    updateAuthUI();
    setupReviewsListener();
});

function updateAuthUI() {
    const addBtn = document.getElementById('addReviewBtn');
    const exportBtn = document.getElementById('exportAiBtn');
    const authBtn = document.getElementById('authBtn');
    if (currentUser) {
        addBtn.style.display = '';
        exportBtn.style.display = '';
        authBtn.textContent = 'Logout';
        authBtn.onclick = () => signOut(auth);
    } else {
        addBtn.style.display = 'none';
        exportBtn.style.display = 'none';
        authBtn.textContent = 'Login';
        authBtn.onclick = showLoginModal;
    }
}

document.getElementById('exportAiBtn').addEventListener('click', async (event) => {
    const user = currentUser;
    if (!user) return;
    const button = event.currentTarget;
    button.disabled = true;
    try {
        const snapshot = await get(ref(db, `reviews/${user.uid}`));
        if (currentUser?.uid !== user.uid) throw new Error('Your login changed. Please try again.');
        const count = downloadAiExport(snapshot.val());
        showToast(`Exported ${count} reviews`);
    } catch (error) {
        showToast(`Export failed: ${error.message}`);
    } finally {
        button.disabled = false;
    }
});

function showLoginModal() {
    const overlay = document.getElementById('loginOverlay');
    overlay.classList.add('active');
}

function hideLoginModal() {
    const overlay = document.getElementById('loginOverlay');
    overlay.classList.remove('active');
    document.getElementById('loginError').textContent = '';
}

function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;
    const errorEl = document.getElementById('loginError');
    errorEl.textContent = '';

    signInWithEmailAndPassword(auth, email, password)
        .then(() => {
            hideLoginModal();
            showToast('Logged in!');
        })
        .catch((err) => {
            errorEl.textContent = 'Invalid email or password';
        });
}

function isLoggedIn() {
    return currentUser !== null;
}

// ===== State =====
let allReviews = {};
let currentView = 'all';
let searchQuery = '';
let sortBy = 'dateReviewed';
let filterScore = '';
let filterTag = '';
let filterStatus = '';
let filterCreator = '';
let filterYearFrom = '';
let filterYearTo = '';
let bulkMode = false;
let selectedIds = new Set();

// ===== DOM Elements =====
const mainContent = document.getElementById('mainContent');
const modalOverlay = document.getElementById('modalOverlay');
const reviewForm = document.getElementById('reviewForm');
const addReviewBtn = document.getElementById('addReviewBtn');
const modalClose = document.getElementById('modalClose');
const cancelBtn = document.getElementById('cancelBtn');
const modalTitle = document.getElementById('modalTitle');
const scoreSlider = document.getElementById('reviewScore');
const scoreDisplay = document.getElementById('scoreDisplay');
const navTabs = document.getElementById('navTabs');
const toast = document.getElementById('toast');

// ===== Type Config =====
const TYPE_CONFIG = {
    movie: { icon: '🎬', label: 'Movie' },
    tvshow: { icon: '📺', label: 'TV Show' },
    videogame: { icon: '🎮', label: 'Video Game' },
    boardgame: { icon: '🎲', label: 'Board Game' },
    book: { icon: '📚', label: 'Book' }
};

const SOURCE_LABELS = {
    imdb: 'IMDb',
    tmdb: 'TMDB',
    tvdb: 'TVDB',
    bgg: 'BoardGameGeek',
    igdb: 'IGDB',
    steam: 'Steam',
    epic: 'Epic Games',
    gog: 'GOG',
    ubisoft: 'Ubisoft',
    xbox: 'Xbox',
    playstation: 'PlayStation',
    goodreads: 'Goodreads',
    openlibrary: 'OpenLibrary',
    iranketab: 'IranKetab',
    ganjoor: 'Ganjoor',
    wikipedia: 'Wikipedia',
    other: 'Link'
};

const SOURCE_OPTIONS = Object.entries(SOURCE_LABELS).map(([val, label]) =>
    `<option value="${val}">${label}</option>`
).join('');

const TYPE_SOURCES = {
    movie: ['imdb', 'tmdb', 'tvdb', 'wikipedia', 'other'],
    tvshow: ['imdb', 'tmdb', 'tvdb', 'wikipedia', 'other'],
    videogame: ['steam', 'epic', 'gog', 'ubisoft', 'xbox', 'playstation', 'igdb', 'wikipedia', 'other'],
    boardgame: ['bgg', 'wikipedia', 'other'],
    book: ['goodreads', 'openlibrary', 'iranketab', 'ganjoor', 'wikipedia', 'other']
};

function getSourceOptionsForType(type) {
    const sources = TYPE_SOURCES[type];
    if (!sources) return SOURCE_OPTIONS;
    return sources.map(val =>
        `<option value="${val}">${SOURCE_LABELS[val] || val}</option>`
    ).join('');
}

// ===== Router =====
function getRoute() {
    const hash = window.location.hash || '#/';
    const parts = hash.replace('#/', '').split('/');
    return { path: parts[0] || 'all', param: parts[1] || null, param2: parts[2] || null };
}

function navigate(hash) {
    window.location.hash = hash;
}

window.addEventListener('hashchange', handleRoute);

function handleRoute() {
    const route = getRoute();

    if (route.path === 'review' && route.param) {
        // Support both #/review/{uid}/{id} and legacy #/review/{id}
        if (route.param2) {
            renderSingleReview(route.param2, route.param); // uid, id
        } else {
            // Legacy link or own review
            renderSingleReview(route.param, currentUser ? currentUser.uid : null);
        }
    } else if (route.path === 'add') {
        openModal();
    } else if (route.path === 'edit' && route.param) {
        openModal(route.param);
    } else {
        currentView = route.path || 'all';
        updateActiveTab();
        renderReviewList();
    }
}

function updateActiveTab() {
    document.querySelectorAll('.nav-tab').forEach(tab => {
        const type = tab.dataset.type;
        tab.classList.toggle('active', type === currentView);
    });
}

// ===== Firebase Listeners =====
function setupReviewsListener() {
    // Detach old listener
    if (reviewsListener) {
        reviewsListener();
        reviewsListener = null;
    }
    if (!currentUser) {
        allReviews = {};
        reviewsRef = null;
        handleRoute();
        return;
    }
    reviewsRef = ref(db, `reviews/${currentUser.uid}`);
    reviewsListener = onValue(reviewsRef, (snapshot) => {
        allReviews = snapshot.val() || {};
        handleRoute();
    });
}

// ===== Creator Filter Helpers =====
function getCreatorFieldsForView() {
    const typeMap = { movies: 'movie', tvshows: 'tvshow', videogames: 'videogame', boardgames: 'boardgame', books: 'book' };
    const view = typeMap[currentView] || currentView;
    switch (view) {
        case 'movie':
        case 'tvshow':
            return ['director', 'creator', 'actors'];
        case 'videogame':
            return ['developer'];
        case 'boardgame':
            return ['designer'];
        case 'book':
            return ['author', 'narrator'];
        default: // 'all'
            return ['author', 'narrator', 'director', 'creator', 'actors', 'designer', 'developer'];
    }
}

function getCreatorLabel() {
    const typeMap = { movies: 'movie', tvshows: 'tvshow', videogames: 'videogame', boardgames: 'boardgame', books: 'book' };
    const view = typeMap[currentView] || currentView;
    switch (view) {
        case 'movie':
        case 'tvshow':
            return 'Director / Actor';
        case 'videogame':
            return 'Developer';
        case 'boardgame':
            return 'Designer';
        case 'book':
            return 'Author / Narrator';
        default:
            return null; // hide on All page
    }
}

function shouldShowReviewInCreatorList(r) {
    const typeMap = { movies: 'movie', tvshows: 'tvshow', videogames: 'videogame', boardgames: 'boardgame', books: 'book' };
    const view = typeMap[currentView] || currentView;
    if (view === 'all') return true;
    return r.type === view;
}

// ===== Combobox Helper =====
function setupCombobox(inputId, dropdownId, options, onSelect) {
    const input = document.getElementById(inputId);
    const dropdown = document.getElementById(dropdownId);
    if (!input || !dropdown) return;

    function showDropdown(filter) {
        const query = filter.toLowerCase();
        const filtered = query
            ? options.filter(o => o.toLowerCase().includes(query))
            : options;
        if (filtered.length === 0) {
            dropdown.innerHTML = '';
            dropdown.classList.remove('open');
            return;
        }
        dropdown.innerHTML = filtered.map(o =>
            `<div class="combobox-option" data-value="${escapeHtml(o)}">${escapeHtml(o)}</div>`
        ).join('');
        dropdown.classList.add('open');

        dropdown.querySelectorAll('.combobox-option').forEach(opt => {
            opt.addEventListener('mousedown', (e) => {
                e.preventDefault();
                input.value = opt.dataset.value;
                dropdown.classList.remove('open');
                onSelect(opt.dataset.value);
            });
        });
    }

    input.addEventListener('focus', () => showDropdown(input.value));
    input.addEventListener('input', () => showDropdown(input.value));
    input.addEventListener('blur', () => {
        setTimeout(() => dropdown.classList.remove('open'), 150);
    });

    // Allow clearing by emptying the field
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            dropdown.classList.remove('open');
            onSelect(input.value);
        }
        if (e.key === 'Escape') {
            dropdown.classList.remove('open');
            input.blur();
        }
    });
    // Clear filter if input is cleared
    input.addEventListener('change', () => {
        if (!input.value) onSelect('');
    });
}

// ===== Render: Review List =====
function renderReviewList() {
    let reviews = Object.entries(allReviews).map(([id, data]) => ({ id, ...data }));

    // Filter by type
    if (currentView !== 'all') {
        const typeMap = {
            movies: 'movie',
            tvshows: 'tvshow',
            videogames: 'videogame',
            boardgames: 'boardgame',
            books: 'book'
        };
        const filterType = typeMap[currentView] || currentView;
        reviews = reviews.filter(r => r.type === filterType);
    }

    // Filter by search (title, tags, meta values)
    if (searchQuery) {
        const q = searchQuery.toLowerCase();
        reviews = reviews.filter(r =>
            r.title.toLowerCase().includes(q) ||
            (r.tags && r.tags.some(t => t.toLowerCase().includes(q))) ||
            (r.meta && Object.values(r.meta).some(v => String(v).toLowerCase().includes(q)))
        );
    }

    // Filter by score range
    if (filterScore) {
        if (filterScore === '10') {
            reviews = reviews.filter(r => r.score === 10);
        } else {
            const [min, max] = filterScore.split('-').map(Number);
            reviews = reviews.filter(r => r.score >= min && r.score <= max);
        }
    }

    // Filter by tag
    if (filterTag) {
        const ft = filterTag.toLowerCase();
        reviews = reviews.filter(r => r.tags && r.tags.some(t => t.toLowerCase() === ft));
    }

    // Filter by status
    if (filterStatus) {
        reviews = reviews.filter(r => r.status === filterStatus);
    }

    // Filter by creator (context-specific)
    if (filterCreator) {
        const fc = filterCreator.toLowerCase();
        reviews = reviews.filter(r => {
            if (!r.meta) return false;
            const fields = getCreatorFieldsForView();
            return fields.some(field => r.meta[field] && r.meta[field].toLowerCase().includes(fc));
        });
    }

    // Filter by year range
    if (filterYearFrom) {
        reviews = reviews.filter(r => r.meta && r.meta.year && parseInt(r.meta.year) >= parseInt(filterYearFrom));
    }
    if (filterYearTo) {
        reviews = reviews.filter(r => r.meta && r.meta.year && parseInt(r.meta.year) <= parseInt(filterYearTo));
    }

    // Sort
    reviews.sort((a, b) => {
        switch (sortBy) {
            case 'score': return (b.score || 0) - (a.score || 0);
            case 'scoreLow': return (a.score || 0) - (b.score || 0);
            case 'title': return (a.title || '').localeCompare(b.title || '');
            case 'dateConsumed': return (b.dateConsumed || '').localeCompare(a.dateConsumed || '');
            default: return (b.createdAt || 0) - (a.createdAt || 0);
        }
    });

    // Collect all tags and creators for filter dropdowns (context-specific)
    const allTags = new Set();
    const allCreators = new Set();
    const creatorFields = getCreatorFieldsForView();
    Object.values(allReviews).forEach(r => {
        if (r.tags) r.tags.forEach(t => allTags.add(t));
        if (r.meta && shouldShowReviewInCreatorList(r)) {
            creatorFields.forEach(field => {
                if (r.meta[field]) {
                    r.meta[field].split(',').forEach(v => {
                        const trimmed = v.trim();
                        if (trimmed) allCreators.add(trimmed);
                    });
                }
            });
        }
    });

    const typeName = currentView === 'all' ? 'All Reviews' :
        (TYPE_CONFIG[currentView]?.label ? TYPE_CONFIG[currentView].label + 's' :
        currentView.charAt(0).toUpperCase() + currentView.slice(1));

    const hasActiveFilters = filterScore || filterTag || filterStatus || filterCreator || filterYearFrom || filterYearTo;
    const creatorLabel = getCreatorLabel();
    const tagOptions = [...allTags].sort();
    const creatorOptions = [...allCreators].sort();

    mainContent.innerHTML = `
        <div class="list-layout">
            <aside class="sidebar">
                <div class="sidebar-section">
                    <h3>Sort</h3>
                    <select class="sidebar-select" id="sortSelect">
                        <option value="dateReviewed" ${sortBy === 'dateReviewed' ? 'selected' : ''}>Newest First</option>
                        <option value="score" ${sortBy === 'score' ? 'selected' : ''}>Highest Score</option>
                        <option value="scoreLow" ${sortBy === 'scoreLow' ? 'selected' : ''}>Lowest Score</option>
                        <option value="title" ${sortBy === 'title' ? 'selected' : ''}>Title A–Z</option>
                        <option value="dateConsumed" ${sortBy === 'dateConsumed' ? 'selected' : ''}>Date Consumed</option>
                    </select>
                </div>
                <div class="sidebar-section">
                    <h3>Score</h3>
                    <select class="sidebar-select" id="filterScoreSelect">
                        <option value="">All</option>
                        <option value="10" ${filterScore === '10' ? 'selected' : ''}>10 ⭐</option>
                        <option value="8-9" ${filterScore === '8-9' ? 'selected' : ''}>8–9</option>
                        <option value="6-7" ${filterScore === '6-7' ? 'selected' : ''}>6–7</option>
                        <option value="4-5" ${filterScore === '4-5' ? 'selected' : ''}>4–5</option>
                        <option value="1-3" ${filterScore === '1-3' ? 'selected' : ''}>1–3</option>
                    </select>
                </div>
                <div class="sidebar-section">
                    <h3>Status</h3>
                    <select class="sidebar-select" id="filterStatusSelect">
                        <option value="">All</option>
                        <option value="completed" ${filterStatus === 'completed' ? 'selected' : ''}>Completed</option>
                        <option value="in-progress" ${filterStatus === 'in-progress' ? 'selected' : ''}>In Progress</option>
                        <option value="dropped" ${filterStatus === 'dropped' ? 'selected' : ''}>Dropped</option>
                        <option value="playing" ${filterStatus === 'playing' ? 'selected' : ''}>Playing</option>
                        <option value="abandoned" ${filterStatus === 'abandoned' ? 'selected' : ''}>Abandoned</option>
                        <option value="avoid" ${filterStatus === 'avoid' ? 'selected' : ''}>Avoid</option>
                    </select>
                </div>
                <div class="sidebar-section">
                    <h3>Year</h3>
                    <div class="sidebar-year-range">
                        <input type="number" class="sidebar-input" id="filterYearFrom" placeholder="From" value="${filterYearFrom}">
                        <span class="sidebar-year-sep">–</span>
                        <input type="number" class="sidebar-input" id="filterYearTo" placeholder="To" value="${filterYearTo}">
                    </div>
                </div>
                ${tagOptions.length > 0 ? `
                    <div class="sidebar-section">
                        <h3>Tag</h3>
                        <div class="combobox" id="tagCombobox">
                            <input type="text" class="sidebar-input" id="filterTagInput" placeholder="Type to filter..." value="${escapeHtml(filterTag)}" autocomplete="off">
                            <div class="combobox-dropdown" id="tagDropdown"></div>
                        </div>
                    </div>
                ` : ''}
                ${creatorLabel && creatorOptions.length > 0 ? `
                    <div class="sidebar-section">
                        <h3>${creatorLabel}</h3>
                        <div class="combobox" id="creatorCombobox">
                            <input type="text" class="sidebar-input" id="filterCreatorInput" placeholder="Type to filter..." value="${escapeHtml(filterCreator)}" autocomplete="off">
                            <div class="combobox-dropdown" id="creatorDropdown"></div>
                        </div>
                    </div>
                ` : ''}
                ${hasActiveFilters ? `
                    <button class="btn btn-secondary btn-sm" id="clearFiltersBtn" style="margin-top: 0.75rem; width: 100%;">Clear Filters</button>
                ` : ''}
            </aside>
            <div class="list-content">
                <div class="reviews-header">
                    <h1>${typeName} (${reviews.length})</h1>
                    <div class="reviews-header-actions">
                        ${isLoggedIn() && ['movie', 'movies', 'tvshow', 'tvshows', 'videogame', 'videogames', 'book', 'books'].includes(currentView) ? `<button class="btn btn-secondary btn-sm" id="bulkRefreshBtn" title="Refresh metadata from API for all ${typeName}">🔄 Refresh All</button>` : ''}
                        ${isLoggedIn() ? `<button class="btn btn-secondary btn-sm" id="bulkToggleBtn">${bulkMode ? 'Cancel' : 'Select'}</button>` : ''}
                        <input type="text" class="search-input" id="searchInput" 
                            placeholder="Search title, author, tag..." value="${escapeHtml(searchQuery)}">
                    </div>
                </div>
                ${bulkMode ? `
                    <div class="bulk-actions-bar">
                        <label class="bulk-select-all"><input type="checkbox" id="bulkSelectAll"> Select All (${reviews.length})</label>
                        <span class="bulk-count" id="bulkCount">${selectedIds.size} selected</span>
                        <button class="btn btn-primary btn-sm" id="bulkModifyBtn" disabled>Modify</button>
                        <button class="btn btn-danger btn-sm" id="bulkDeleteBtn" disabled>Delete</button>
                    </div>
                ` : ''}
                ${reviews.length === 0 ? renderEmptyState() : `
                    <div class="review-grid">
                        ${reviews.map(r => renderCard(r, bulkMode)).join('')}
                    </div>
                `}
            </div>
        </div>
    `;

    // Attach event listeners
    let searchDebounceTimer = null;
    document.getElementById('searchInput').addEventListener('input', (e) => {
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => {
            searchQuery = e.target.value;
            renderReviewList();
        }, 600);
    });
    document.getElementById('sortSelect').addEventListener('change', (e) => {
        sortBy = e.target.value;
        renderReviewList();
    });
    document.getElementById('filterScoreSelect').addEventListener('change', (e) => {
        filterScore = e.target.value;
        renderReviewList();
    });
    document.getElementById('filterStatusSelect').addEventListener('change', (e) => {
        filterStatus = e.target.value;
        renderReviewList();
    });

    // Year range filters
    const yearFromInput = document.getElementById('filterYearFrom');
    const yearToInput = document.getElementById('filterYearTo');
    yearFromInput.addEventListener('change', (e) => {
        filterYearFrom = e.target.value;
        renderReviewList();
    });
    yearToInput.addEventListener('change', (e) => {
        filterYearTo = e.target.value;
        renderReviewList();
    });

    // Searchable tag combobox
    setupCombobox('filterTagInput', 'tagDropdown', tagOptions, (val) => {
        filterTag = val;
        renderReviewList();
    });

    // Searchable creator combobox
    setupCombobox('filterCreatorInput', 'creatorDropdown', creatorOptions, (val) => {
        filterCreator = val;
        renderReviewList();
    });

    const clearBtn = document.getElementById('clearFiltersBtn');
    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            filterScore = '';
            filterTag = '';
            filterStatus = '';
            filterCreator = '';
            filterYearFrom = '';
            filterYearTo = '';
            renderReviewList();
        });
    }

    // Card click handlers
    document.querySelectorAll('.review-card').forEach(card => {
        card.addEventListener('click', (e) => {
            if (bulkMode) {
                e.stopPropagation();
                const id = card.dataset.id;
                if (selectedIds.has(id)) selectedIds.delete(id);
                else selectedIds.add(id);
                renderReviewList();
                return;
            }
            navigate(`#/review/${card.dataset.id}`);
            cardTooltip.style.display = 'none';
            tooltipVisible = false;
        });
    });

    // Bulk checkboxes
    document.querySelectorAll('.bulk-checkbox').forEach(cb => {
        cb.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = cb.dataset.id;
            if (cb.checked) selectedIds.add(id);
            else selectedIds.delete(id);
            updateBulkUI();
        });
    });

    // Bulk toggle button
    const bulkToggleBtn = document.getElementById('bulkToggleBtn');
    if (bulkToggleBtn) {
        bulkToggleBtn.addEventListener('click', () => {
            bulkMode = !bulkMode;
            selectedIds.clear();
            renderReviewList();
        });
    }

    // Bulk refresh button
    const bulkRefreshBtn = document.getElementById('bulkRefreshBtn');
    if (bulkRefreshBtn) {
        const refreshTypeMap = { movies: 'movie', tvshows: 'tvshow', videogames: 'videogame', boardgames: 'boardgame', books: 'book' };
        const refreshType = refreshTypeMap[currentView] || currentView;
        bulkRefreshBtn.addEventListener('click', () => startBulkRefresh(refreshType, reviews));
    }

    // Bulk select all
    const selectAllCb = document.getElementById('bulkSelectAll');
    if (selectAllCb) {
        selectAllCb.addEventListener('change', () => {
            const allCards = document.querySelectorAll('.review-card');
            if (selectAllCb.checked) {
                allCards.forEach(c => selectedIds.add(c.dataset.id));
            } else {
                selectedIds.clear();
            }
            renderReviewList();
        });
    }

    // Bulk modify
    const bulkModifyBtn = document.getElementById('bulkModifyBtn');
    if (bulkModifyBtn) {
        bulkModifyBtn.addEventListener('click', showBulkModifyModal);
    }

    // Bulk delete
    const bulkDeleteBtn = document.getElementById('bulkDeleteBtn');
    if (bulkDeleteBtn) {
        bulkDeleteBtn.addEventListener('click', bulkDelete);
    }

    updateBulkUI();
}

function renderCard(review, showCheckbox = false) {
    const config = TYPE_CONFIG[review.type] || { icon: '❓', label: 'Unknown' };
    const imageHtml = review.imageUrl
        ? `<img class="card-image" src="${escapeHtml(review.imageUrl)}" alt="${escapeHtml(review.title)}" loading="lazy">`
        : `<div class="card-image-placeholder">${config.icon}</div>`;

    return `
        <div class="review-card ${showCheckbox ? 'bulk-selectable' : ''} ${selectedIds.has(review.id) ? 'bulk-selected' : ''}" data-id="${review.id}">
            ${showCheckbox ? `<input type="checkbox" class="bulk-checkbox" data-id="${review.id}" ${selectedIds.has(review.id) ? 'checked' : ''}>` : ''}
            ${imageHtml}
            <div class="card-body">
                <div class="card-top">
                    <div>
                        <div class="card-title">${escapeHtml(review.title)}</div>
                        <div class="card-meta">
                            <span class="card-type-badge">${config.icon} ${config.label}</span>
                            ${review.status ? `<span class="card-status ${review.status}">${formatStatus(review.status)}</span>` : ''}
                        </div>
                    </div>
                    <div class="score-badge score-${review.score}">${review.score}</div>
                </div>
                ${review.dateConsumed ? `<div class="card-meta" style="margin-top: 0.5rem;">${formatDate(review.dateConsumed)}</div>` : ''}
            </div>
        </div>
    `;
}

function renderEmptyState() {
    return `
        <div class="empty-state">
            <div class="empty-state-icon">🎯</div>
            <h2>No reviews yet</h2>
            <p>Add your first review using the button above.</p>
        </div>
    `;
}

// ===== Bulk Actions =====
function updateBulkUI() {
    const countEl = document.getElementById('bulkCount');
    const modBtn = document.getElementById('bulkModifyBtn');
    const delBtn = document.getElementById('bulkDeleteBtn');
    if (countEl) countEl.textContent = `${selectedIds.size} selected`;
    if (modBtn) modBtn.disabled = selectedIds.size === 0;
    if (delBtn) delBtn.disabled = selectedIds.size === 0;
}

async function bulkDelete() {
    if (selectedIds.size === 0) return;
    if (!confirm(`Delete ${selectedIds.size} reviews? This cannot be undone.`)) return;

    let deleted = 0;
    for (const id of selectedIds) {
        try {
            await remove(ref(db, `reviews/${currentUser.uid}/${id}`));
            deleted++;
        } catch (e) {
            console.error('Delete failed:', id, e);
        }
    }
    showToast(`Deleted ${deleted} reviews`);
    selectedIds.clear();
    bulkMode = false;
}

function showBulkModifyModal() {
    if (selectedIds.size === 0) return;
    const overlay = document.getElementById('bulkModifyOverlay');
    overlay.classList.add('active');
    document.getElementById('bulkModifyCount').textContent = selectedIds.size;
}

function hideBulkModifyModal() {
    document.getElementById('bulkModifyOverlay').classList.remove('active');
}

async function applyBulkModify() {
    const field = document.getElementById('bulkField').value;
    const value = document.getElementById('bulkValue').value.trim();
    if (!field) { showToast('Select a field'); return; }

    const updates = {};
    for (const id of selectedIds) {
        if (field === 'score') {
            updates[`reviews/${currentUser.uid}/${id}/score`] = parseInt(value) || 0;
        } else if (field === 'status') {
            updates[`reviews/${currentUser.uid}/${id}/status`] = value;
        } else if (field === 'tags') {
            updates[`reviews/${currentUser.uid}/${id}/tags`] = value.split(',').map(t => t.trim()).filter(Boolean);
        } else {
            // meta fields
            updates[`reviews/${currentUser.uid}/${id}/meta/${field}`] = value;
        }
    }

    try {
        await update(ref(db), updates);
        showToast(`Updated ${selectedIds.size} reviews`);
        hideBulkModifyModal();
        selectedIds.clear();
        bulkMode = false;
    } catch (e) {
        showToast('Error: ' + e.message);
    }
}

// ===== Render: Single Review =====
async function renderSingleReview(id, uid = null) {
    let review = null;
    const isOwnReview = uid && currentUser && uid === currentUser.uid;

    if (!uid || isOwnReview) {
        // Local data
        review = allReviews[id];
    } else {
        // Fetch from another user's data
        try {
            const snap = await get(ref(db, `reviews/${uid}/${id}`));
            review = snap.val();
        } catch (e) {
            review = null;
        }
    }

    if (!review) {
        mainContent.innerHTML = `
            <div class="empty-state">
                <div class="empty-state-icon">🔍</div>
                <h2>Review not found</h2>
                <p>This review may have been deleted.</p>
                <a href="#/" class="btn btn-primary">Back to Reviews</a>
            </div>
        `;
        return;
    }

    const config = TYPE_CONFIG[review.type] || { icon: '❓', label: 'Unknown' };
    const imageHtml = review.imageUrl
        ? `<img class="review-detail-image" src="${escapeHtml(review.imageUrl)}" alt="${escapeHtml(review.title)}">`
        : `<div class="review-detail-image-placeholder">${config.icon}</div>`;

    const shareUid = uid || (currentUser ? currentUser.uid : '');
    const shareUrl = `${window.location.origin}${window.location.pathname}#/review/${shareUid}/${id}`;

    mainContent.innerHTML = `
        <div class="review-detail">
            <a href="#/" class="review-detail-back">← Back to Reviews</a>
            
            <div class="review-detail-header">
                ${imageHtml}
                <div class="review-detail-info">
                    <h1 class="review-detail-title">${escapeHtml(review.title)}</h1>
                    <div class="review-detail-meta">
                        <span class="card-type-badge">${config.icon} ${config.label}</span>
                        ${review.status ? `<span class="card-status ${review.status}">${formatStatus(review.status)}</span>` : ''}
                        ${review.dateConsumed ? `<span>Consumed: ${formatDate(review.dateConsumed)}</span>` : ''}
                    </div>
                    <div class="score-badge review-detail-score score-${review.score}">${review.score}</div>
                </div>
            </div>

            ${review.review ? `
                <div class="review-detail-section">
                    <h3>Review</h3>
                    <div class="review-text ${review.reviewLang === 'fa' ? 'review-text-fa' : ''}">${escapeHtml(review.review)}</div>
                </div>
            ` : ''}

            ${review.meta && Object.keys(review.meta).length > 0 ? `
                <div class="review-detail-section">
                    <h3>Details</h3>
                    <div class="review-detail-meta-list">
                        ${getOrderedMeta(review).map(({key, val}) => {
                            if (key === 'year') {
                                return `<div class="meta-item">${formatYearDisplay(val)}</div>`;
                            }
                            return `<div class="meta-item"><strong>${formatMetaLabel(key)}:</strong> ${escapeHtml(val)}</div>`;
                        }).join('')}
                    </div>
                </div>
            ` : ''}

            ${(() => {
                let links = review.externalLinks || [];
                if (links.length === 0 && review.externalUrl) {
                    links = [{ url: review.externalUrl, source: review.externalSource || 'other' }];
                }
                if (links.length === 0) return '';
                return `<div class="review-detail-section">
                    <h3>External Links</h3>
                    ${links.map(l => `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer" class="review-detail-link">
                        🔗 ${SOURCE_LABELS[l.source] || 'Link'}
                    </a>`).join('')}
                </div>`;
            })()}

            ${review.tags && review.tags.length > 0 ? `
                <div class="review-detail-section">
                    <h3>Tags</h3>
                    <div class="review-detail-tags">
                        ${review.tags.map(t => `<span class="tag">${escapeHtml(t)}</span>`).join('')}
                    </div>
                </div>
            ` : ''}

            <div class="review-detail-actions">
                <button class="btn btn-secondary" onclick="copyShareLink('${id}')">📋 Copy Link</button>
                ${isOwnReview || (!uid && isLoggedIn()) ? `
                    <button class="btn btn-primary" onclick="openModal('${id}')">✏️ Edit</button>
                    <button class="btn btn-danger" onclick="deleteReview('${id}')">🗑️ Delete</button>
                ` : ''}
            </div>
        </div>
    `;
}

// ===== Modal =====
// ===== Type-Specific Fields =====
const TYPE_FIELDS = {
    movie: [
        { id: 'director', label: 'Director(s)', type: 'text' },
        { id: 'actors', label: 'Actor(s)', type: 'text' },
        { id: 'year', label: 'Year', type: 'number' },
        { id: 'studio', label: 'Studio / Company', type: 'text' }
    ],
    tvshow: [
        { id: 'creator', label: 'Creator(s)', type: 'text' },
        { id: 'actors', label: 'Actor(s)', type: 'text' },
        { id: 'year', label: 'Year (e.g. 2021-2024)', type: 'text' },
        { id: 'network', label: 'Network / Platform', type: 'text' },
        { id: 'showStatus', label: 'Show Status', type: 'select', options: ['Ongoing', 'Completed', 'Canceled'] },
        { id: 'seasons', label: 'Seasons', type: 'number' },
        { id: 'episodes', label: 'Episodes', type: 'number' },
        { id: 'lastWatched', label: 'Last Watched (e.g. S02E05)', type: 'text' }
    ],
    videogame: [
        { id: 'developer', label: 'Developer(s)', type: 'text' },
        { id: 'year', label: 'Year', type: 'number' },
        { id: 'platform', label: 'Platform(s)', type: 'text' }
    ],
    boardgame: [
        { id: 'designer', label: 'Designer(s)', type: 'text' },
        { id: 'year', label: 'Year', type: 'number' },
        { id: 'playerCount', label: 'Player Count', type: 'text' }
    ],
    book: [
        { id: 'author', label: 'Author(s)', type: 'text' },
        { id: 'year', label: 'Year', type: 'number' },
        { id: 'translator', label: 'Translator(s)', type: 'text' },
        { id: 'format', label: 'Format', type: 'select', options: ['Physical', 'eBook', 'Audiobook', 'Podcast'] },
        { id: 'narrator', label: 'Narrator(s)', type: 'text' },
        { id: 'publisher', label: 'Audiobook Publisher', type: 'text' }
    ]
};

function renderTypeFields(type, data = {}) {
    const container = document.getElementById('typeSpecificFields');
    const fields = TYPE_FIELDS[type];
    if (!fields) {
        container.innerHTML = '';
        return;
    }
    container.innerHTML = `<div class="type-fields-grid">
        ${fields.map(f => {
            if (f.type === 'select') {
                return `<div class="form-group">
                    <label for="field_${f.id}">${f.label}</label>
                    <select id="field_${f.id}">
                        <option value="">Select...</option>
                        ${f.options.map(o => `<option value="${o}" ${data[f.id] === o ? 'selected' : ''}>${o}</option>`).join('')}
                    </select>
                </div>`;
            }
            if (f.id === 'year') {
                const yearVal = data[f.id] || '';
                const yearNum = parseInt(yearVal);
                const calLabel = yearNum ? (isJalaliYear(yearNum) ? '☀️ شمسی' : '📅 AD') : '';
                const inputType = f.type === 'text' ? 'text' : 'number';
                const placeholder = f.type === 'text' ? 'e.g. 2021-2024 or 1400-1403' : 'e.g. 2024 or 1403';
                return `<div class="form-group">
                    <label for="field_${f.id}">${f.label}</label>
                    <div class="year-input-wrapper">
                        <input type="${inputType}" id="field_${f.id}" value="${escapeHtml(yearVal)}" placeholder="${placeholder}">
                        <span class="year-cal-label" id="yearCalLabel_${f.id}">${calLabel}</span>
                        <button type="button" class="btn btn-secondary btn-sm year-toggle" onclick="toggleYearCalendar('field_${f.id}')" title="Convert Shamsi ↔ Gregorian">🔄</button>
                    </div>
                </div>`;
            }
            return `<div class="form-group">
                <label for="field_${f.id}">${f.label}</label>
                <input type="${f.type}" id="field_${f.id}" value="${escapeHtml(data[f.id] || '')}" placeholder="${f.label}">
            </div>`;
        }).join('')}
    </div>`;

    // Attach year input listener for live calendar label update
    const yearInput = document.getElementById('field_year');
    if (yearInput) {
        yearInput.addEventListener('input', () => updateYearCalLabel('field_year'));
    }
}

function getTypeFieldValues(type) {
    const fields = TYPE_FIELDS[type];
    if (!fields) return {};
    const values = {};
    fields.forEach(f => {
        const el = document.getElementById(`field_${f.id}`);
        if (el && el.value.trim()) values[f.id] = el.value.trim();
    });
    return values;
}

// ===== Multi External Links =====
let linkCounter = 0;

function addLinkRow(url = '', source = '') {
    const container = document.getElementById('externalLinksContainer');
    const idx = linkCounter++;
    if (!source && url) source = detectSource(url);
    const currentType = document.getElementById('reviewType')?.value || '';
    const options = getSourceOptionsForType(currentType);
    const row = document.createElement('div');
    row.className = 'link-row';
    row.dataset.idx = idx;
    row.draggable = true;
    row.innerHTML = `
        <span class="link-drag-handle" title="Drag to reorder">⠿</span>
        <input type="url" class="link-url" placeholder="https://..." value="${escapeHtml(url)}">
        <select class="link-source">
            <option value="">Auto-detect</option>
            ${options}
        </select>
        <button type="button" class="btn btn-danger btn-sm link-remove" onclick="removeLinkRow(${idx})">✕</button>
    `;
    container.appendChild(row);
    if (source) row.querySelector('.link-source').value = source;
    setupLinkDrag(row);
}

function removeLinkRow(idx) {
    const row = document.querySelector(`.link-row[data-idx="${idx}"]`);
    if (row) row.remove();
}

let draggedLinkRow = null;

function setupLinkDrag(row) {
    const handle = row.querySelector('.link-drag-handle');

    // Only start drag from the handle
    handle.addEventListener('mousedown', () => { row.draggable = true; });
    row.addEventListener('mousedown', (e) => {
        if (!e.target.classList.contains('link-drag-handle')) row.draggable = false;
    });

    row.addEventListener('dragstart', (e) => {
        draggedLinkRow = row;
        row.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
    });

    row.addEventListener('dragend', () => {
        row.classList.remove('dragging');
        draggedLinkRow = null;
        document.querySelectorAll('.link-row.drag-over').forEach(r => r.classList.remove('drag-over'));
    });

    row.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (draggedLinkRow && draggedLinkRow !== row) {
            e.dataTransfer.dropEffect = 'move';
            row.classList.add('drag-over');
        }
    });

    row.addEventListener('dragleave', () => {
        row.classList.remove('drag-over');
    });

    row.addEventListener('drop', (e) => {
        e.preventDefault();
        row.classList.remove('drag-over');
        if (draggedLinkRow && draggedLinkRow !== row) {
            const container = document.getElementById('externalLinksContainer');
            const rows = [...container.querySelectorAll('.link-row')];
            const fromIdx = rows.indexOf(draggedLinkRow);
            const toIdx = rows.indexOf(row);
            if (fromIdx < toIdx) {
                row.after(draggedLinkRow);
            } else {
                row.before(draggedLinkRow);
            }
        }
    });
}

function getExternalLinks() {
    const rows = document.querySelectorAll('.link-row');
    const links = [];
    rows.forEach(row => {
        const url = row.querySelector('.link-url').value.trim();
        if (!url) return;
        let source = row.querySelector('.link-source').value;
        if (!source) source = detectSource(url);
        links.push({ url, source });
    });
    return links;
}

function renderLinksInForm(links) {
    const container = document.getElementById('externalLinksContainer');
    container.innerHTML = '';
    linkCounter = 0;
    if (links && links.length > 0) {
        links.forEach(l => addLinkRow(l.url, l.source));
    } else {
        addLinkRow(); // start with one empty row
    }
}

// ===== Persian (Jalali) / Gregorian Year Conversion =====
function gregorianToJalali(gy) {
    // Approximate: only converts year (assumes March 21 as new year)
    if (gy <= 621) return gy;
    return gy - 621;
}

function jalaliToGregorian(jy) {
    return jy + 621;
}

function isJalaliYear(year) {
    // Jalali years are typically < 1500, Gregorian > 1500
    return year < 1500;
}

function toggleYearCalendar(fieldId) {
    const input = document.getElementById(fieldId);
    const raw = input.value.trim();
    if (!raw) return;

    // Handle year ranges like "2021-2024" or "2021-"
    if (raw.includes('-')) {
        const parts = raw.split('-');
        const start = parseInt(parts[0]);
        const end = parts[1] ? parseInt(parts[1]) : null;
        if (!start) return;
        if (isJalaliYear(start)) {
            const convStart = jalaliToGregorian(start);
            const convEnd = end ? jalaliToGregorian(end) : '';
            input.value = `${convStart}-${convEnd}`;
            showToast(`Converted: ${raw} شمسی → ${input.value} AD`);
        } else {
            const convStart = gregorianToJalali(start);
            const convEnd = end ? gregorianToJalali(end) : '';
            input.value = `${convStart}-${convEnd}`;
            showToast(`Converted: ${raw} AD → ${input.value} شمسی`);
        }
    } else {
        const val = parseInt(raw);
        if (!val) return;
        if (isJalaliYear(val)) {
            input.value = jalaliToGregorian(val);
            showToast(`Converted: ${val} شمسی → ${input.value} AD`);
        } else {
            const jalali = gregorianToJalali(val);
            input.value = jalali;
            showToast(`Converted: ${val} AD → ${jalali} شمسی`);
        }
    }
    updateYearCalLabel(fieldId);
}

function updateYearCalLabel(fieldId) {
    const input = document.getElementById(fieldId);
    const label = document.getElementById(`yearCalLabel_${fieldId.replace('field_', '')}`);
    if (!label) return;
    const val = parseInt(input.value);
    if (!val) { label.textContent = ''; return; }
    label.textContent = isJalaliYear(val) ? '☀️ شمسی' : '📅 AD';
}

function openModal(editId = null) {
    modalOverlay.classList.add('active');
    reviewForm.reset();
    document.getElementById('reviewId').value = '';
    document.getElementById('typeSpecificFields').innerHTML = '';
    document.getElementById('searchYear').value = '';
    scoreDisplay.textContent = '5';
    scoreSlider.value = 5;

    if (editId && allReviews[editId]) {
        const review = allReviews[editId];
        modalTitle.textContent = 'Edit Review';
        document.getElementById('reviewId').value = editId;
        document.getElementById('reviewType').value = review.type || '';
        updateStatusOptions(review.type || '', review.status || 'completed');
        document.getElementById('reviewStatus').value = review.status || 'completed';
        document.getElementById('reviewTitle').value = review.title || '';
        scoreSlider.value = review.score != null ? review.score : 5;
        scoreDisplay.textContent = review.score != null ? review.score : 5;
        document.getElementById('reviewLang').value = review.reviewLang || 'en';
        document.getElementById('reviewText').value = review.review || '';
        updateReviewTextDirection();
        // Migrate old single-link to multi-link format
        let links = review.externalLinks || [];
        if (links.length === 0 && review.externalUrl) {
            links = [{ url: review.externalUrl, source: review.externalSource || '' }];
        }
        renderLinksInForm(links);
        document.getElementById('imageUrl').value = review.imageUrl || '';
        document.getElementById('dateConsumed').value = review.dateConsumed || '';
        document.getElementById('reviewTags').value = (review.tags || []).join(', ');
        renderTypeFields(review.type, review.meta || {});
    } else {
        modalTitle.textContent = 'Add Review';
        renderLinksInForm([]);
    }
}

function closeModal() {
    modalOverlay.classList.remove('active');
    searchResultsContainer.style.display = 'none';
    // If we navigated to #/add or #/edit, go back
    const route = getRoute();
    if (route.path === 'add' || route.path === 'edit') {
        navigate('#/');
    }
}

// ===== Form Submit =====
reviewForm.addEventListener('submit', (e) => {
    e.preventDefault();

    const id = document.getElementById('reviewId').value;
    const tagsRaw = document.getElementById('reviewTags').value;
    const tags = tagsRaw ? tagsRaw.split(',').map(t => t.trim()).filter(Boolean) : [];

    const externalLinks = getExternalLinks();

    const type = document.getElementById('reviewType').value;
    const reviewData = {
        type: type,
        status: document.getElementById('reviewStatus').value,
        title: document.getElementById('reviewTitle').value.trim(),
        score: parseInt(scoreSlider.value),
        review: document.getElementById('reviewText').value.trim(),
        reviewLang: document.getElementById('reviewLang').value,
        externalLinks: externalLinks,
        imageUrl: document.getElementById('imageUrl').value.trim(),
        dateConsumed: document.getElementById('dateConsumed').value,
        dateReviewed: new Date().toISOString().split('T')[0],
        tags: tags,
        meta: getTypeFieldValues(type),
        updatedAt: Date.now()
    };

    if (id) {
        // Update existing
        update(ref(db, `reviews/${currentUser.uid}/${id}`), reviewData);
        showToast('Review updated!');
    } else {
        // Create new
        reviewData.createdAt = Date.now();
        const newRef = push(reviewsRef);
        set(newRef, reviewData);
        showToast('Review added!');
    }

    allDbReviews = null; // invalidate cache so new review appears in suggestions
    closeModal();
});

// ===== Delete =====
function deleteReview(id) {
    if (confirm('Are you sure you want to delete this review?')) {
        remove(ref(db, `reviews/${currentUser.uid}/${id}`));
        showToast('Review deleted');
        navigate('#/');
    }
}

// ===== Share =====
function copyShareLink(id) {
    const uid = currentUser ? currentUser.uid : '';
    const url = `${window.location.origin}${window.location.pathname}#/review/${uid}/${id}`;
    navigator.clipboard.writeText(url).then(() => {
        showToast('Link copied to clipboard!');
    }).catch(() => {
        // Fallback
        const input = document.createElement('input');
        input.value = url;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
        showToast('Link copied!');
    });
}

// ===== Helpers =====
function detectSource(url) {
    if (url.includes('imdb.com')) return 'imdb';
    if (url.includes('themoviedb.org')) return 'tmdb';
    if (url.includes('thetvdb.com')) return 'tvdb';
    if (url.includes('boardgamegeek.com')) return 'bgg';
    if (url.includes('igdb.com')) return 'igdb';
    if (url.includes('store.steampowered.com') || url.includes('steampowered.com')) return 'steam';
    if (url.includes('epicgames.com') || url.includes('store.epicgames.com')) return 'epic';
    if (url.includes('gog.com')) return 'gog';
    if (url.includes('ubisoft.com') || url.includes('store.ubi.com')) return 'ubisoft';
    if (url.includes('xbox.com') || url.includes('microsoft.com/store')) return 'xbox';
    if (url.includes('playstation.com') || url.includes('store.playstation.com')) return 'playstation';
    if (url.includes('goodreads.com')) return 'goodreads';
    if (url.includes('openlibrary.org')) return 'openlibrary';
    if (url.includes('iranketab.ir')) return 'iranketab';
    if (url.includes('ganjoor.net')) return 'ganjoor';
    if (url.includes('wikipedia.org')) return 'wikipedia';
    return 'other';
}

function formatStatus(status) {
    switch (status) {
        case 'completed': return 'Completed';
        case 'in-progress': return 'In Progress';
        case 'dropped': return 'Dropped';
        case 'playing': return 'Playing';
        case 'abandoned': return 'Abandoned';
        case 'avoid': return 'Avoid';
        default: return status;
    }
}

function updateStatusOptions(type, currentStatus) {
    const statusSelect = document.getElementById('reviewStatus');
    if (!statusSelect) return;
    let options;
    if (type === 'boardgame') {
        options = [
            { value: 'playing', label: 'Playing' },
            { value: 'abandoned', label: 'Abandoned' },
            { value: 'avoid', label: 'Avoid' }
        ];
    } else {
        options = [
            { value: 'completed', label: 'Completed' },
            { value: 'in-progress', label: 'In Progress' },
            { value: 'dropped', label: 'Dropped' },
            { value: 'avoid', label: 'Avoid' }
        ];
    }
    statusSelect.innerHTML = options.map(o =>
        `<option value="${o.value}" ${currentStatus === o.value ? 'selected' : ''}>${o.label}</option>`
    ).join('');
}

function formatMetaLabel(key) {
    const labels = {
        director: 'Director', creator: 'Creator', actors: 'Actors', year: 'Year',
        studio: 'Studio', network: 'Network', seasons: 'Seasons', episodes: 'Episodes',
        showStatus: 'Show Status', lastWatched: 'Last Watched',
        developer: 'Developer', platform: 'Platform',
        designer: 'Designer', playerCount: 'Players',
        author: 'Author', translator: 'Translator', format: 'Format',
        narrator: 'Narrator', publisher: 'Publisher'
    };
    return labels[key] || key;
}

function getOrderedMeta(review) {
    const fields = TYPE_FIELDS[review.type];
    if (!fields) {
        return Object.entries(review.meta).map(([key, val]) => ({ key, val }));
    }
    const ordered = [];
    const fieldIds = fields.map(f => f.id);
    // Add fields in TYPE_FIELDS order
    fieldIds.forEach(id => {
        if (review.meta[id] != null && review.meta[id] !== '') {
            ordered.push({ key: id, val: String(review.meta[id]) });
        }
    });
    // Add any extra meta keys not in TYPE_FIELDS
    Object.entries(review.meta).forEach(([key, val]) => {
        if (!fieldIds.includes(key) && val != null && val !== '') {
            ordered.push({ key, val: String(val) });
        }
    });
    return ordered;
}

function formatYearDisplay(val) {
    // Handle year ranges like "2021-2024" or "2021-"
    const parts = String(val).split('-').map(s => s.trim());
    if (parts.length === 1) {
        // Single year
        const yearNum = parseInt(parts[0]);
        if (!yearNum) return `<strong>Year:</strong> ${escapeHtml(val)}`;
        const calType = isJalaliYear(yearNum) ? '☀️ شمسی' : '📅 AD';
        const converted = isJalaliYear(yearNum)
            ? `${jalaliToGregorian(yearNum)} AD`
            : `${gregorianToJalali(yearNum)} شمسی`;
        return `<strong>Year:</strong> ${escapeHtml(val)} <span class="year-cal-badge">${calType}</span> <span class="year-converted">(${converted})</span>`;
    }
    // Year range
    const startYear = parseInt(parts[0]);
    const endYear = parts[1] ? parseInt(parts[1]) : null;
    if (!startYear) return `<strong>Year:</strong> ${escapeHtml(val)}`;
    const startCal = isJalaliYear(startYear) ? 'شمسی' : 'AD';
    let display = `<strong>Year:</strong> ${escapeHtml(val)} <span class="year-cal-badge">${startCal === 'شمسی' ? '☀️ شمسی' : '📅 AD'}</span>`;
    // Show conversion
    if (startCal === 'شمسی') {
        const convStart = jalaliToGregorian(startYear);
        const convEnd = endYear ? jalaliToGregorian(endYear) : '';
        display += ` <span class="year-converted">(${convStart}${convEnd ? '-' + convEnd : '-'} AD)</span>`;
    } else {
        const convStart = gregorianToJalali(startYear);
        const convEnd = endYear ? gregorianToJalali(endYear) : '';
        display += ` <span class="year-converted">(${convStart}${convEnd ? '-' + convEnd : '-'} شمسی)</span>`;
    }
    return display;
}

function formatDate(dateStr) {
    if (!dateStr) return '';
    const date = new Date(dateStr + 'T00:00:00');
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function showToast(message) {
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
}

// ===== Card Hover Tooltip =====
const cardTooltip = document.getElementById('cardTooltip');
let tooltipVisible = false;

function buildTooltipContent(review) {
    let html = '';

    if (review.review) {
        const rtl = review.reviewLang === 'fa' ? ' rtl' : '';
        html += `<div class="tt-review${rtl}">${escapeHtml(review.review)}</div>`;
    }

    const meta = review.meta || {};
    const metaParts = [];
    if (meta.director) metaParts.push(`Director: ${meta.director}`);
    if (meta.creator) metaParts.push(`Creator: ${meta.creator}`);
    if (meta.developer) metaParts.push(`Developer: ${meta.developer}`);
    if (meta.author) metaParts.push(`Author: ${meta.author}`);
    if (meta.designer) metaParts.push(`Designer: ${meta.designer}`);
    if (meta.actors) metaParts.push(`Cast: ${meta.actors}`);
    if (meta.year) metaParts.push(`Year: ${meta.year}`);
    if (meta.platform) metaParts.push(`Platform: ${meta.platform}`);
    if (meta.network) metaParts.push(`Network: ${meta.network}`);

    if (metaParts.length) {
        html += `<div class="tt-meta">${metaParts.map(p => `<span>${escapeHtml(p)}</span>`).join('')}</div>`;
    }

    if (review.tags && review.tags.length) {
        html += `<div class="tt-tags">${review.tags.map(t => `<span class="tt-tag">${escapeHtml(t)}</span>`).join('')}</div>`;
    }

    return html || '<div class="tt-meta"><span>No details</span></div>';
}

mainContent.addEventListener('mouseover', (e) => {
    const card = e.target.closest('.review-card');
    if (!card) return;
    const id = card.dataset.id;
    const review = allReviews[id];
    if (!review) return;

    cardTooltip.innerHTML = buildTooltipContent(review);
    cardTooltip.style.display = 'block';
    tooltipVisible = true;
});

mainContent.addEventListener('mousemove', (e) => {
    if (!tooltipVisible) return;
    const x = e.clientX + 16;
    const y = e.clientY + 16;
    // Keep tooltip on screen
    const rect = cardTooltip.getBoundingClientRect();
    const maxX = window.innerWidth - rect.width - 8;
    const maxY = window.innerHeight - rect.height - 8;
    cardTooltip.style.left = Math.min(x, maxX) + 'px';
    cardTooltip.style.top = Math.min(y, maxY) + 'px';
});

mainContent.addEventListener('mouseout', (e) => {
    const card = e.target.closest('.review-card');
    if (!card) return;
    const related = e.relatedTarget?.closest('.review-card');
    if (related === card) return; // still inside same card
    cardTooltip.style.display = 'none';
    tooltipVisible = false;
});

// ===== Event Listeners =====
addReviewBtn.addEventListener('click', () => openModal());
modalClose.addEventListener('click', closeModal);
cancelBtn.addEventListener('click', closeModal);
// Clicking outside the modal no longer closes it to prevent accidental data loss

scoreSlider.addEventListener('input', () => {
    scoreDisplay.textContent = scoreSlider.value;
});

// Type change → render type-specific fields
document.getElementById('reviewType').addEventListener('change', (e) => {
    renderTypeFields(e.target.value);
    updateStatusOptions(e.target.value, document.getElementById('reviewStatus').value);
});

// Add Link button
document.getElementById('addLinkBtn').addEventListener('click', () => addLinkRow());

// Language change → update textarea direction
document.getElementById('reviewLang').addEventListener('change', updateReviewTextDirection);

function updateReviewTextDirection() {
    const lang = document.getElementById('reviewLang').value;
    const textarea = document.getElementById('reviewText');
    if (lang === 'fa') {
        textarea.dir = 'rtl';
        textarea.classList.add('rtl-input');
        textarea.placeholder = 'بررسی خود را بنویسید...';
    } else {
        textarea.dir = 'ltr';
        textarea.classList.remove('rtl-input');
        textarea.placeholder = 'Write your review...';
    }
}

// ===== Metadata Auto-Fetch (TMDB, game search Worker, Open Library) =====
const TMDB_API_KEY = '0de3409b5270f98494b552581059ae03';
const GAME_SEARCH_WORKER_URL = 'https://onetoten-game-search.ontoten.workers.dev';

const searchMetaBtn = document.getElementById('searchMetaBtn');
const searchResultsContainer = document.getElementById('searchResults');

searchMetaBtn.addEventListener('click', () => searchMetadata());

// ===== DB Autocomplete (cross-user) =====
let allDbReviews = null; // cached flat array of all reviews across users
let dbAutocompleteTimer = null;

async function loadAllDbReviews() {
    if (allDbReviews) return allDbReviews;
    const snapshot = await get(ref(db, 'reviews'));
    const data = snapshot.val() || {};
    allDbReviews = [];
    // data is { uid: { reviewId: reviewObj, ... }, ... }
    for (const [uid, reviews] of Object.entries(data)) {
        if (!reviews || typeof reviews !== 'object') continue;
        for (const [id, review] of Object.entries(reviews)) {
            if (review && review.title) {
                allDbReviews.push({ ...review, _uid: uid, _id: id });
            }
        }
    }
    return allDbReviews;
}

function searchDbReviews(query) {
    if (!allDbReviews || !query) return [];
    const q = query.toLowerCase();
    // Deduplicate by title (case-insensitive), prefer the one with more metadata
    const seen = new Map();
    for (const r of allDbReviews) {
        const key = r.title.toLowerCase();
        if (key.includes(q)) {
            if (!seen.has(key) || (r.imageUrl && !seen.get(key).imageUrl)) {
                seen.set(key, r);
            }
        }
    }
    return [...seen.values()].slice(0, 8);
}

function showDbSuggestions(query) {
    const results = searchDbReviews(query);
    if (results.length === 0) {
        searchResultsContainer.style.display = 'none';
        return;
    }

    const config = (type) => TYPE_CONFIG[type] || { icon: '❓', label: 'Unknown' };

    searchResultsContainer.style.display = 'block';
    searchResultsContainer.innerHTML = results.map((r, i) => `
        <div class="search-result-item" data-db-idx="${i}">
            ${r.imageUrl ? `<img src="${escapeHtml(r.imageUrl)}" alt="" onerror="this.style.display='none'">` : ''}
            <div class="sr-info">
                <div class="sr-title">${config(r.type).icon} ${escapeHtml(r.title)}</div>
                <div class="sr-detail">${escapeHtml([r.meta?.year, r.meta?.director || r.meta?.developer || r.meta?.author || r.meta?.creator || r.meta?.designer || '', config(r.type).label].filter(Boolean).join(' · '))}</div>
            </div>
        </div>
    `).join('');

    searchResultsContainer._dbResults = results;

    searchResultsContainer.querySelectorAll('[data-db-idx]').forEach(item => {
        item.addEventListener('click', () => {
            const idx = parseInt(item.dataset.dbIdx);
            applyDbReview(searchResultsContainer._dbResults[idx]);
            searchResultsContainer.style.display = 'none';
        });
    });
}

function applyDbReview(review) {
    // Fill everything except score
    document.getElementById('reviewType').value = review.type || '';
    updateStatusOptions(review.type || '', review.status || 'completed');
    document.getElementById('reviewStatus').value = review.status || 'completed';
    document.getElementById('reviewTitle').value = review.title || '';
    document.getElementById('reviewLang').value = review.reviewLang || 'en';
    document.getElementById('imageUrl').value = review.imageUrl || '';
    document.getElementById('reviewTags').value = (review.tags || []).join(', ');

    // Render external links
    let links = review.externalLinks || [];
    if (links.length === 0 && review.externalUrl) {
        links = [{ url: review.externalUrl, source: review.externalSource || '' }];
    }
    renderLinksInForm(links);

    // Render type-specific fields
    renderTypeFields(review.type, review.meta || {});

    // Don't set review text (that's personal), don't set score
    // Don't set dateConsumed (that's personal)
    updateReviewTextDirection();
    showToast('Filled from existing review!');
}

document.getElementById('reviewTitle').addEventListener('input', (e) => {
    const query = e.target.value.trim();
    clearTimeout(dbAutocompleteTimer);

    if (query.length < 2) {
        searchResultsContainer.style.display = 'none';
        return;
    }

    dbAutocompleteTimer = setTimeout(async () => {
        await loadAllDbReviews();
        showDbSuggestions(query);
    }, 250);
});

// Also allow Enter in title field to trigger API search if type supports it
document.getElementById('reviewTitle').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        const type = document.getElementById('reviewType').value;
        if (['movie', 'tvshow', 'videogame', 'book'].includes(type)) {
            e.preventDefault();
            searchMetadata();
        }
    }
});

async function searchMetadata() {
    const titleInput = document.getElementById('reviewTitle').value.trim();
    const type = document.getElementById('reviewType').value;
    const year = document.getElementById('searchYear').value.trim();

    if (!titleInput) { showToast('Enter a title to search'); return; }
    if (!type) { showToast('Select a type first'); return; }

    if (!['movie', 'tvshow', 'videogame', 'book'].includes(type)) {
        showToast('Auto-fetch is available for Movies, TV Shows, Video Games, and Books');
        return;
    }

    searchResultsContainer.style.display = 'block';
    searchResultsContainer.innerHTML = '<div class="sr-loading">Searching...</div>';

    try {
        let results = [];

        // Check if input is an IMDb or TVDB URL
        const imdbMatch = titleInput.match(/imdb\.com\/title\/(tt\d+)/);
        const tvdbMatch = titleInput.match(/thetvdb\.com\/(?:series|movies)\/[^\/]+/);

        if (imdbMatch && (type === 'movie' || type === 'tvshow')) {
            results = await lookupByImdbId(imdbMatch[1]);
        } else if (type === 'movie') {
            results = await searchTMDB(titleInput, 'movie', year);
        } else if (type === 'tvshow') {
            results = await searchTMDB(titleInput, 'tv', year);
        } else if (type === 'videogame') {
            results = await searchGameCatalog(titleInput);
        } else if (type === 'book') {
            results = await searchGoogleBooks(titleInput);
        }

        // Sort exact title matches first
        const query = titleInput.toLowerCase();
        results.sort((a, b) => {
            const aExact = a.title.toLowerCase() === query ? 0 : 1;
            const bExact = b.title.toLowerCase() === query ? 0 : 1;
            return aExact - bExact;
        });

        if (results.length === 0) {
            searchResultsContainer.innerHTML = '<div class="sr-empty">No results found</div>';
            return;
        }

        const gameBrainAttribution = results.some(r => r.meta.provider === 'gamebrain')
            ? '<div style="padding:0.5rem 0.75rem;font-size:0.75rem;color:var(--text-muted)">Game data by <a href="https://gamebrain.co/" target="_blank" rel="noopener noreferrer">GameBrain</a></div>'
            : '';

        searchResultsContainer.innerHTML = results.map((r, i) => `
            <div class="search-result-item" data-idx="${i}">
                <img src="${escapeHtml(r.image || '')}" alt="" onerror="this.style.display='none'">
                <div class="sr-info">
                    <div class="sr-title">${escapeHtml(r.title)}</div>
                    <div class="sr-detail">${escapeHtml(r.detail)}</div>
                </div>
            </div>
        `).join('') + gameBrainAttribution;

        // Store results for selection
        searchResultsContainer._results = results;

        searchResultsContainer.querySelectorAll('.search-result-item').forEach(item => {
            item.addEventListener('click', () => {
                const idx = parseInt(item.dataset.idx);
                applyMetadata(searchResultsContainer._results[idx], type);
                searchResultsContainer.style.display = 'none';
            });
        });
    } catch (e) {
        searchResultsContainer.innerHTML = `<div class="sr-empty">Error: ${e.message}</div>`;
    }
}

async function lookupByImdbId(imdbId) {
    const url = `https://api.themoviedb.org/3/find/${imdbId}?api_key=${TMDB_API_KEY}&external_source=imdb_id`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('TMDB lookup failed');
    const data = await resp.json();

    const items = [...(data.movie_results || []), ...(data.tv_results || [])];
    return items.map(item => {
        const title = item.title || item.name || '';
        const mediaType = item.media_type || (item.title ? 'movie' : 'tv');
        const year = (item.release_date || item.first_air_date || '').substring(0, 4);
        const image = item.poster_path ? `https://image.tmdb.org/t/p/w92${item.poster_path}` : '';

        return {
            title,
            detail: year ? `${year}` : 'Unknown year',
            image,
            meta: {
                year,
                imageUrl: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : '',
                tmdbId: item.id,
                mediaType,
                imdbId
            }
        };
    });
}

async function searchTMDB(query, mediaType, year = '') {
    let url = `https://api.themoviedb.org/3/search/${mediaType}?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(query)}&page=1`;
    if (year) {
        url += mediaType === 'movie' ? `&year=${year}` : `&first_air_date_year=${year}`;
    }
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('TMDB request failed');
    const data = await resp.json();

    return (data.results || []).slice(0, 8).map(item => {
        const title = item.title || item.name || '';
        const year = (item.release_date || item.first_air_date || '').substring(0, 4);
        const image = item.poster_path ? `https://image.tmdb.org/t/p/w92${item.poster_path}` : '';
        const overview = item.overview || '';

        return {
            title,
            detail: year ? `${year}` : 'Unknown year',
            image,
            // Metadata to fill
            meta: {
                year: year,
                imageUrl: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : '',
                tmdbId: item.id,
                mediaType
            }
        };
    });
}

async function fetchTMDBDetails(tmdbId, mediaType) {
    const url = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${TMDB_API_KEY}&append_to_response=credits,external_ids`;
    const resp = await fetch(url);
    if (!resp.ok) return {};
    return await resp.json();
}

async function requestGameSearch(path, params = {}) {
    if (!GAME_SEARCH_WORKER_URL) {
        throw new Error('Game search Worker URL is not configured. See README setup.');
    }

    const url = new URL(path, GAME_SEARCH_WORKER_URL);
    for (const [key, value] of Object.entries(params)) {
        url.searchParams.set(key, value);
    }

    const resp = await fetch(url);
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || `Game search failed (${resp.status})`);
    return data;
}

async function searchGameCatalog(query) {
    const data = await requestGameSearch('/games/search', { q: query });
    return data.results || [];
}

async function fetchGameDetails(provider, id) {
    const data = await requestGameSearch('/games/details', { provider, id: String(id) });
    return data.details || {};
}

async function searchGoogleBooks(query) {
    const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=8`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('Open Library request failed');
    const data = await resp.json();

    return (data.docs || []).slice(0, 8).map(doc => {
        const authors = (doc.author_name || []).join(', ');
        const year = doc.first_publish_year ? String(doc.first_publish_year) : '';
        const coverId = doc.cover_i;
        const image = coverId ? `https://covers.openlibrary.org/b/id/${coverId}-S.jpg` : '';

        return {
            title: doc.title || '',
            detail: [authors, year].filter(Boolean).join(' · '),
            image,
            meta: {
                year,
                author: authors,
                publisher: (doc.publisher || [])[0] || '',
                imageUrl: coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : '',
                openLibraryKey: doc.key || ''
            }
        };
    });
}

async function applyMetadata(result, type) {
    const meta = result.meta;
    document.getElementById('reviewTitle').value = result.title;

    if (meta.imageUrl) {
        document.getElementById('imageUrl').value = meta.imageUrl;
    }

    if (type === 'movie' || type === 'tvshow') {
        // Fetch detailed info from TMDB
        showToast('Fetching details...');
        const details = await fetchTMDBDetails(meta.tmdbId, meta.mediaType);

        // Build external links
        const links = [];
        const extIds = details.external_ids || {};
        const imdbId = meta.imdbId || extIds.imdb_id || details.imdb_id;
        if (imdbId) links.push({ url: `https://www.imdb.com/title/${imdbId}/`, source: 'imdb' });
        links.push({ url: `https://www.themoviedb.org/${meta.mediaType}/${meta.tmdbId}`, source: 'tmdb' });
        if (extIds.tvdb_id) links.push({ url: `https://thetvdb.com/?tab=series&id=${extIds.tvdb_id}`, source: 'tvdb' });
        if (extIds.wikidata_id) links.push({ url: `https://www.wikidata.org/wiki/${extIds.wikidata_id}`, source: 'wikipedia' });
        renderLinksInForm(links);

        // Render type fields first (to ensure inputs exist)
        const metaData = { year: meta.year };
        if (type === 'movie') {
            const directors = (details.credits?.crew || []).filter(c => c.job === 'Director').map(c => c.name).join(', ');
            const actors = (details.credits?.cast || []).slice(0, 5).map(c => c.name).join(', ');
            const studio = (details.production_companies || []).slice(0, 2).map(c => c.name).join(', ');
            metaData.director = directors;
            metaData.actors = actors;
            metaData.studio = studio;
        } else {
            // TV Show
            const creators = (details.created_by || []).map(c => c.name).join(', ');
            const actors = (details.credits?.cast || []).slice(0, 5).map(c => c.name).join(', ');
            const network = (details.networks || []).slice(0, 2).map(n => n.name).join(', ');
            const yearStart = (details.first_air_date || '').substring(0, 4);
            const yearEnd = details.status === 'Ended' ? (details.last_air_date || '').substring(0, 4) : '';
            metaData.creator = creators;
            metaData.actors = actors;
            metaData.network = network;
            metaData.year = yearEnd ? `${yearStart}-${yearEnd}` : `${yearStart}-`;
            metaData.seasons = details.number_of_seasons ? String(details.number_of_seasons) : '';
            metaData.episodes = details.number_of_episodes ? String(details.number_of_episodes) : '';
            if (details.status === 'Ended' || details.status === 'Canceled') {
                metaData.showStatus = details.status === 'Canceled' ? 'Canceled' : 'Completed';
            } else {
                metaData.showStatus = 'Ongoing';
            }
        }

        renderTypeFields(type, metaData);

        // Set poster as cover
        if (details.poster_path) {
            document.getElementById('imageUrl').value = `https://image.tmdb.org/t/p/w500${details.poster_path}`;
        }
    } else if (type === 'videogame') {
        showToast('Fetching details...');
        let details = {};
        if (meta.provider === 'rawg') {
            try {
                details = await fetchGameDetails(meta.provider, meta.rawgId);
            } catch (e) {
                console.warn('RAWG details unavailable; using search result metadata.', e);
            }
        }

        const metaData = {
            year: meta.year || details.year || '',
            platform: meta.platform || details.platform || '',
            developer: meta.developer || details.developer || ''
        };

        renderTypeFields(type, metaData);

        const imageUrl = details.imageUrl || meta.imageUrl;
        if (imageUrl) {
            document.getElementById('imageUrl').value = imageUrl;
        }
    } else if (type === 'book') {
        const metaData = {
            author: meta.author || '',
            year: meta.year || ''
        };

        renderTypeFields(type, metaData);

        if (meta.imageUrl) {
            document.getElementById('imageUrl').value = meta.imageUrl;
        }
    }

    showToast('Metadata filled!');
}

// ===== Bulk Refresh Metadata =====
function isReviewComplete(review, type) {
    const meta = review.meta || {};
    const links = review.externalLinks || [];
    const hasImage = !!review.imageUrl;
    const hasLinks = links.length >= 2;

    if (type === 'movie') {
        return hasImage && hasLinks && meta.director && meta.year;
    } else if (type === 'tvshow') {
        return hasImage && hasLinks && meta.creator && meta.year;
    } else if (type === 'videogame') {
        return hasImage && meta.developer && meta.year;
    } else if (type === 'book') {
        return hasImage && meta.author && meta.year;
    }
    return true;
}

async function startBulkRefresh(type, reviews) {
    const overlay = document.getElementById('bulkRefreshOverlay');
    const title = document.getElementById('bulkRefreshTitle');
    const statusEl = document.getElementById('brStatus');
    const percentEl = document.getElementById('brPercent');
    const progressFill = document.getElementById('brProgressFill');
    const updatedEl = document.getElementById('brUpdated');
    const skippedEl = document.getElementById('brSkipped');
    const failedEl = document.getElementById('brFailed');
    const logEl = document.getElementById('brLog');

    const typeLabel = TYPE_CONFIG[type]?.label || type;
    title.textContent = `Refresh ${typeLabel} Metadata`;
    overlay.classList.add('active');
    logEl.innerHTML = '';
    progressFill.style.width = '0%';
    updatedEl.textContent = '0';
    skippedEl.textContent = '0';
    failedEl.textContent = '0';

    document.getElementById('bulkRefreshClose').onclick = () => {
        overlay.classList.remove('active');
        bulkRefreshAbort = true;
    };

    bulkRefreshAbort = false;

    const incomplete = reviews.filter(r => !isReviewComplete(r, type));
    const total = incomplete.length;

    if (total === 0) {
        statusEl.textContent = 'All reviews already complete!';
        percentEl.textContent = '100%';
        progressFill.style.width = '100%';
        skippedEl.textContent = String(reviews.length);
        brLog(logEl, `All ${reviews.length} reviews have complete metadata.`, 'skip');
        return;
    }

    brLog(logEl, `Found ${total} incomplete out of ${reviews.length} total. Starting...`, 'info');
    statusEl.textContent = `Processing 0 / ${total}`;

    let updated = 0, skipped = 0, failed = 0;

    for (let i = 0; i < incomplete.length; i++) {
        if (bulkRefreshAbort) {
            brLog(logEl, 'Aborted by user.', 'error');
            break;
        }

        const review = incomplete[i];
        const pct = Math.round(((i + 1) / total) * 100);
        statusEl.textContent = `Processing ${i + 1} / ${total}`;
        percentEl.textContent = `${pct}%`;
        progressFill.style.width = `${pct}%`;

        try {
            const result = await refreshSingleReview(review, type);
            if (result === 'updated') {
                updated++;
                brLog(logEl, `✅ ${review.title}`, 'success');
            } else if (result === 'not-found') {
                failed++;
                brLog(logEl, `❌ ${review.title} — not found on API`, 'error');
            } else {
                skipped++;
            }
        } catch (e) {
            failed++;
            brLog(logEl, `❌ ${review.title} — ${e.message}`, 'error');
        }

        updatedEl.textContent = String(updated);
        skippedEl.textContent = String(skipped);
        failedEl.textContent = String(failed);

        // Rate limit: ~250ms between requests
        await new Promise(r => setTimeout(r, 250));
    }

    statusEl.textContent = 'Done!';
    brLog(logEl, `\nFinished: ${updated} updated, ${skipped} skipped, ${failed} not found.`, 'info');
}

let bulkRefreshAbort = false;

function brLog(logEl, msg, cls = 'info') {
    const colors = { success: '#22c55e', skip: '#eab308', error: '#ef4444', info: '#94a3b8' };
    const div = document.createElement('div');
    div.style.color = colors[cls] || colors.info;
    div.textContent = msg;
    logEl.appendChild(div);
    logEl.scrollTop = logEl.scrollHeight;
}

async function refreshSingleReview(review, type) {
    const meta = review.meta || {};
    const year = meta.year ? String(meta.year).split('-')[0] : '';

    let tmdbResult = null;
    let details = null;

    if (type === 'movie' || type === 'tvshow') {
        const mediaType = type === 'movie' ? 'movie' : 'tv';
        // Try to find by existing IMDb link first
        const imdbLink = (review.externalLinks || []).find(l => l.source === 'imdb');
        const imdbMatch = imdbLink?.url?.match(/tt\d+/);

        if (imdbMatch) {
            const results = await lookupByImdbId(imdbMatch[0]);
            if (results.length > 0) tmdbResult = results[0];
        }

        if (!tmdbResult) {
            const results = await searchTMDB(review.title, mediaType, year);
            // Pick exact title match, or first result
            tmdbResult = results.find(r => r.title.toLowerCase() === review.title.toLowerCase()) || results[0];
        }

        if (!tmdbResult) return 'not-found';

        details = await fetchTMDBDetails(tmdbResult.meta.tmdbId, tmdbResult.meta.mediaType);
        if (!details || !details.id) return 'not-found';

        const updates = {};
        const newMeta = { ...meta };
        const extIds = details.external_ids || {};

        // Fill missing image
        if (!review.imageUrl && details.poster_path) {
            updates.imageUrl = `https://image.tmdb.org/t/p/w500${details.poster_path}`;
        }

        // Fill missing links
        const existingLinks = review.externalLinks || [];
        const newLinks = [...existingLinks];
        const hasSrc = (src) => newLinks.some(l => l.source === src);

        const imdbId = extIds.imdb_id || details.imdb_id;
        if (imdbId && !hasSrc('imdb')) newLinks.push({ url: `https://www.imdb.com/title/${imdbId}/`, source: 'imdb' });
        if (!hasSrc('tmdb')) newLinks.push({ url: `https://www.themoviedb.org/${tmdbResult.meta.mediaType}/${tmdbResult.meta.tmdbId}`, source: 'tmdb' });
        if (extIds.tvdb_id && !hasSrc('tvdb')) newLinks.push({ url: `https://thetvdb.com/?tab=series&id=${extIds.tvdb_id}`, source: 'tvdb' });
        if (extIds.wikidata_id && !hasSrc('wikipedia')) newLinks.push({ url: `https://www.wikidata.org/wiki/${extIds.wikidata_id}`, source: 'wikipedia' });

        if (newLinks.length !== existingLinks.length) {
            updates.externalLinks = newLinks;
        }

        // Fill missing meta
        if (type === 'movie') {
            if (!newMeta.director) {
                const directors = (details.credits?.crew || []).filter(c => c.job === 'Director').map(c => c.name).join(', ');
                if (directors) newMeta.director = directors;
            }
            if (!newMeta.actors) {
                const actors = (details.credits?.cast || []).slice(0, 5).map(c => c.name).join(', ');
                if (actors) newMeta.actors = actors;
            }
            if (!newMeta.studio) {
                const studio = (details.production_companies || []).slice(0, 2).map(c => c.name).join(', ');
                if (studio) newMeta.studio = studio;
            }
            if (!newMeta.year && tmdbResult.meta.year) newMeta.year = tmdbResult.meta.year;
        } else {
            if (!newMeta.creator) {
                const creators = (details.created_by || []).map(c => c.name).join(', ');
                if (creators) newMeta.creator = creators;
            }
            if (!newMeta.actors) {
                const actors = (details.credits?.cast || []).slice(0, 5).map(c => c.name).join(', ');
                if (actors) newMeta.actors = actors;
            }
            if (!newMeta.network) {
                const network = (details.networks || []).slice(0, 2).map(n => n.name).join(', ');
                if (network) newMeta.network = network;
            }
            if (!newMeta.year) {
                const ys = (details.first_air_date || '').substring(0, 4);
                const ye = details.status === 'Ended' ? (details.last_air_date || '').substring(0, 4) : '';
                if (ys) newMeta.year = ye ? `${ys}-${ye}` : `${ys}-`;
            }
            if (!newMeta.seasons && details.number_of_seasons) newMeta.seasons = String(details.number_of_seasons);
            if (!newMeta.episodes && details.number_of_episodes) newMeta.episodes = String(details.number_of_episodes);
            if (!newMeta.showStatus) {
                if (details.status === 'Ended' || details.status === 'Canceled') {
                    newMeta.showStatus = details.status === 'Canceled' ? 'Canceled' : 'Completed';
                } else {
                    newMeta.showStatus = 'Ongoing';
                }
            }
        }

        if (JSON.stringify(newMeta) !== JSON.stringify(meta)) updates.meta = newMeta;

        if (Object.keys(updates).length === 0) return 'skipped';

        await update(ref(db, `reviews/${currentUser.uid}/${review.id}`), updates);
        return 'updated';

    } else if (type === 'videogame') {
        const results = await searchGameCatalog(review.title);
        const match = results.find(r => r.title.toLowerCase() === review.title.toLowerCase()) || results[0];
        if (!match) return 'not-found';

        let gameDetails = {};
        if (match.meta.provider === 'rawg') {
            try {
                gameDetails = await fetchGameDetails(match.meta.provider, match.meta.rawgId);
            } catch (e) {
                console.warn('RAWG details unavailable during bulk refresh.', e);
            }
        }

        const updates = {};
        const newMeta = { ...meta };

        if (!review.imageUrl && (gameDetails.imageUrl || match.meta.imageUrl)) {
            updates.imageUrl = gameDetails.imageUrl || match.meta.imageUrl;
        }
        if (!newMeta.developer) {
            const dev = gameDetails.developer || match.meta.developer;
            if (dev) newMeta.developer = dev;
        }
        if (!newMeta.year && (gameDetails.year || match.meta.year)) newMeta.year = gameDetails.year || match.meta.year;
        if (!newMeta.platform && (gameDetails.platform || match.meta.platform)) newMeta.platform = gameDetails.platform || match.meta.platform;

        if (JSON.stringify(newMeta) !== JSON.stringify(meta)) updates.meta = newMeta;
        if (Object.keys(updates).length === 0) return 'skipped';

        await update(ref(db, `reviews/${currentUser.uid}/${review.id}`), updates);
        return 'updated';

    } else if (type === 'book') {
        const results = await searchGoogleBooks(review.title);
        const match = results.find(r => r.title.toLowerCase() === review.title.toLowerCase()) || results[0];
        if (!match) return 'not-found';

        const updates = {};
        const newMeta = { ...meta };

        if (!review.imageUrl && match.meta.imageUrl) {
            updates.imageUrl = match.meta.imageUrl;
        }
        if (!newMeta.author && match.meta.author) newMeta.author = match.meta.author;
        if (!newMeta.year && match.meta.year) newMeta.year = match.meta.year;

        if (JSON.stringify(newMeta) !== JSON.stringify(meta)) updates.meta = newMeta;
        if (Object.keys(updates).length === 0) return 'skipped';

        await update(ref(db, `reviews/${currentUser.uid}/${review.id}`), updates);
        return 'updated';
    }

    return 'skipped';
}

// ===== Expose functions for inline onclick handlers =====
window.openModal = openModal;
window.deleteReview = deleteReview;
window.copyShareLink = copyShareLink;
window.handleLogin = handleLogin;
window.hideLoginModal = hideLoginModal;
window.removeLinkRow = removeLinkRow;
window.toggleYearCalendar = toggleYearCalendar;
window.hideBulkModifyModal = hideBulkModifyModal;
window.applyBulkModify = applyBulkModify;

// ===== Init =====
handleRoute();
