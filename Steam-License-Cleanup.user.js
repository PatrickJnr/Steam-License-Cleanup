// ==UserScript==
// @name         Steam License Cleanup
// @namespace    https://github.com/PatrickJnr/Steam-License-Cleanup/
// @version      2.1
// @description  Scans all license pages and allows interactive review before removing licenses based on keywords or date ranges. Features exclusion list, pagination handling, progress bar with detailed feedback, rate-limit handling, persistent settings, summary modal with export, and cancellation.
// @author       PatrickJnr
// @match        https://store.steampowered.com/account/licenses*
// @grant        none
// @updateURL    https://github.com/PatrickJnr/Steam-License-Cleanup/raw/main/Steam-License-Cleanup.user.js
// @downloadURL  https://github.com/PatrickJnr/Steam-License-Cleanup/raw/main/Steam-License-Cleanup.user.js
// ==/UserScript==

(function () {
    'use strict';

    // --- CONFIGURATION & STATE ---
    const DEFAULTS = {
        keywords: ['trailer', 'teaser', 'demo', 'cinematic', 'pegi', 'esrb', 'soundtrack', 'playtest', 'beta', 'alpha'],
        exclusions: ['(Soundtrack)', 'Game Developer'], // Example: protect items with these words
        removalDelay: 600000, // Default 10 minute (600,000 ms) delay between removals
        autoSaveDelay: 1000, // Auto-save settings after 1 second of inactivity
        largeOperationThreshold: 50, // Show extra confirmation for operations over this size
        licenseTypeFilter: 'all', // "all", "game", "dlc", "soundtrack", "demo"
    };
    let state = {
        settings: {
            keywords: [],
            exclusions: [],
            removalDelay: 600000,
            licenseTypeFilter: 'all',
        },
        isCleaning: false,
        removedDetails: [],
        scannedLicenses: [], // Holds { packageId, details, type }
        backupData: [], // Store removed licenses for potential restoration
    };

    // --- STYLES ---
    const addGlobalStyle = () => {
        const style = document.createElement('style');
        style.innerHTML = `
            :root {
                --steam-blue: #66c0f4;
                --steam-blue-hover: #a2d9f8;
                --steam-dark: #1b2838;
                --steam-dark-gradient: linear-gradient(to bottom, #2a475e 5%, #1b2838 95%);
                --steam-light-text: #c7d5e0;
                --steam-white-text: #ffffff;
                --steam-error: #ff3300;
                --steam-warning: #ffcc00;
                --steam-border-color: #3a4b5e;
            }

            /* --- General Layout --- */
            .cleanup-controls-container {
                text-align: center;
                margin-bottom: 20px;
                padding: 15px;
                background-color: rgba(0, 0, 0, 0.2);
                border-radius: 5px;
            }
            .controls-row {
                margin-bottom: 15px;
                display: flex;
                justify-content: center;
                align-items: center;
                gap: 15px;
                flex-wrap: wrap;
            }
            .controls-row label {
                color: var(--steam-light-text);
                font-size: 14px;
            }

            /* --- Buttons --- */
            .steam-cleanup-button {
                background: var(--steam-dark-gradient);
                border: 1px solid var(--steam-blue);
                border-radius: 4px;
                color: var(--steam-light-text);
                font-size: 14px;
                padding: 10px 20px;
                cursor: pointer;
                margin: 5px;
                display: inline-block;
                box-shadow: 0 4px 8px rgba(0, 0, 0, 0.2);
                transition: background-color 0.2s, color 0.2s, box-shadow 0.2s, transform 0.1s;
            }
            .steam-cleanup-button:hover, .steam-cleanup-button:focus-visible {
                background: var(--steam-blue);
                color: var(--steam-white-text);
                box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
                outline: 2px solid var(--steam-blue-hover);
                outline-offset: 2px;
            }
            .steam-cleanup-button:active {
                transform: translateY(1px);
            }
            .steam-cleanup-button:disabled {
                opacity: 0.5;
                cursor: not-allowed;
                transform: none;
                box-shadow: 0 4px 8px rgba(0, 0, 0, 0.2);
                background: var(--steam-dark-gradient);
                color: var(--steam-light-text);
            }
            .steam-cleanup-button.cancel-button {
                background: #c23b22;
                border-color: #ff6347;
            }
            .steam-cleanup-button.cancel-button:hover, .steam-cleanup-button.cancel-button:focus-visible {
                background: #e04a31;
                border-color: #ff8a75;
                outline-color: #ff8a75;
            }

            /* --- Progress Bar --- */
            .progress-bar-container {
                width: 100%;
                background-color: var(--steam-dark);
                border-radius: 4px;
                margin: 10px auto;
                box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.4);
                max-width: 600px;
                padding: 4px;
            }
            .progress-bar {
                width: 0%;
                height: 22px;
                background-color: var(--steam-blue);
                border-radius: 3px;
                text-align: center;
                line-height: 22px;
                color: var(--steam-white-text);
                font-weight: bold;
                text-shadow: 1px 1px 2px rgba(0,0,0,0.5);
                transition: width 0.3s ease-in-out, background-color 0.3s;
            }
            .progress-status-text {
                text-align: center;
                margin-top: 8px;
                color: var(--steam-light-text);
                font-style: italic;
            }

            /* --- Modals --- */
            .modal-overlay {
                position: fixed; top: 0; left: 0; width: 100%; height: 100%;
                background: rgba(0, 0, 0, 0.7);
                backdrop-filter: blur(4px);
                z-index: 999; display: flex;
                align-items: center; justify-content: center;
                animation: fadeInOverlay 0.3s;
            }
            .modal-content {
                background: var(--steam-dark); color: var(--steam-light-text);
                padding: 30px; border: 1px solid var(--steam-blue); border-radius: 8px;
                box-shadow: 0 8px 16px rgba(0, 0, 0, 0.3); z-index: 1000;
                width: 90%; max-width: 800px; max-height: 90vh;
                display: flex; flex-direction: column;
                animation: fadeInModal 0.3s;
            }
            .modal-header h2 {
                margin: 0 0 20px 0;
                color: var(--steam-blue);
            }
            .modal-body {
                overflow-y: auto;
                margin-bottom: 20px;
            }
            .modal-footer {
                margin-top: auto;
                text-align: right;
                border-top: 1px solid var(--steam-border-color);
                padding-top: 20px;
            }

            /* --- Form Elements (in controls & modals) --- */
            .modal-input, .controls-row input[type="date"], .controls-row select {
                background-color: #2a3f5a;
                border: 1px solid var(--steam-blue);
                color: var(--steam-light-text);
                padding: 8px;
                border-radius: 3px;
                transition: border-color 0.2s, box-shadow 0.2s;
            }
            .modal-input:focus, .controls-row input[type="date"]:focus, .controls-row select:focus {
                outline: none;
                border-color: var(--steam-blue-hover);
                box-shadow: 0 0 5px rgba(102, 192, 244, 0.5);
            }
            .modal-textarea {
                width: 98%;
                height: 80px;
                margin-bottom: 15px;
                resize: vertical;
            }
            .modal-input {
                width: 120px;
            }
            .controls-row select {
                padding: 7px; /* Fine-tune select padding */
            }

            /* --- Review List --- */
            #review-list {
                list-style: none;
                padding: 0;
                max-height: 40vh;
                overflow-y: auto;
                border: 1px solid var(--steam-border-color);
                border-radius: 4px;
                background: rgba(0,0,0,0.1);
            }
            #review-list li {
                border-bottom: 1px solid var(--steam-border-color);
            }
            #review-list li:last-child {
                border-bottom: none;
            }
            #review-list label {
                display: flex;
                align-items: center;
                padding: 10px;
                border-radius: 3px;
                transition: background-color 0.2s;
                cursor: pointer;
                word-break: break-word;
            }
            #review-list label:hover {
                background-color: #2a475e;
            }
            #review-list input[type="checkbox"] {
                margin-right: 12px;
                vertical-align: middle;
                width: 16px;
                height: 16px;
                flex-shrink: 0;
            }
            .review-controls {
                margin-bottom: 15px;
                padding-bottom: 15px;
                border-bottom: 1px solid var(--steam-border-color);
            }

            /* --- Animations --- */
            @keyframes fadeInModal {
                from { opacity: 0; transform: scale(0.95); }
                to { opacity: 1; transform: scale(1); }
            }
            @keyframes fadeInOverlay {
                from { opacity: 0; }
                to { opacity: 1; }
            }
        `;
        document.head.appendChild(style);
    };

    // --- HELPERS ---
    const parseSteamDate = (dateString) => {
        if (!dateString) return null;
        try {
            const parsed = new Date(dateString.replace(',', ''));
            return Number.isNaN(parsed.getTime()) ? null : parsed;
        } catch (e) {
            return null;
        }
    };

    const parseInputDate = (inputEl, endOfDay = false) => {
        if (!inputEl) return null;
        let year, month, day;
        if (inputEl.valueAsDate instanceof Date && !Number.isNaN(inputEl.valueAsDate.getTime())) {
            year = inputEl.valueAsDate.getUTCFullYear();
            month = inputEl.valueAsDate.getUTCMonth();
            day = inputEl.valueAsDate.getUTCDate();
        } else if (inputEl.value) {
            const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(inputEl.value);
            if (!match) return null;
            year = Number(match[1]);
            month = Number(match[2]) - 1;
            day = Number(match[3]);
        } else {
            return null;
        }
        return endOfDay ? new Date(year, month, day, 23, 59, 59, 999) : new Date(year, month, day, 0, 0, 0, 0);
    };

    const debounce = (func, wait) => {
        let timeout;
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(timeout);
                func(...args);
            };
            clearTimeout(timeout);
            timeout = setTimeout(later, wait);
        };
    };

    const detectLicenseType = (licenseText) => {
        const text = licenseText.toLowerCase();
        if (text.includes('soundtrack') || text.includes('ost')) return 'soundtrack';
        if (text.includes('dlc') || text.includes('downloadable content')) return 'dlc';
        if (text.includes('demo') || text.includes('trial')) return 'demo';
        return 'game'; // Default to game for everything else
    };

    // Time left is the waits between removals; rate-limit retries are not predictable.
    const calculateETA = (remaining, delayMs) => {
        const etaMs = Math.max(0, remaining - 1) * delayMs;

        const hours = Math.floor(etaMs / (1000 * 60 * 60));
        const minutes = Math.floor((etaMs % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((etaMs % (1000 * 60)) / 1000);

        if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
        if (hours > 0) return `${hours}h ${minutes}m`;
        if (minutes > 0) return `${minutes}m ${seconds}s`;
        return `${seconds}s`;
    };

    const getScriptVersion = () => {
        if (typeof GM_info !== 'undefined' && GM_info.script) {
            return GM_info.script.version || 'x.x';
        }

        const scripts = document.querySelectorAll('script');
        for (let i = scripts.length - 1; i >= 0; i--) {
            const script = scripts[i];
            const content = script.textContent || script.innerHTML || '';

            if (content.includes('@version')) {
                const versionMatch = content.match(/\/\/\s*@version\s+([0-9.]+)/);
                if (versionMatch) {
                    return versionMatch[1];
                }
            }
        }

        return '2.1';
    };

    // --- LOCALSTORAGE & SETTINGS ---
    const loadSettings = () => {
        try {
            const saved = localStorage.getItem('steamLicenseCleanupSettings');
            const parsed = saved ? JSON.parse(saved) : {};
            state.settings = { ...JSON.parse(JSON.stringify(DEFAULTS)), ...parsed };
        } catch (e) {
            console.error('Failed to load settings:', e);
            state.settings = JSON.parse(JSON.stringify(DEFAULTS));
        }
    };

    const saveSettings = () => {
        try {
            localStorage.setItem('steamLicenseCleanupSettings', JSON.stringify(state.settings));
        } catch (e) {
            console.error('Failed to save settings:', e);
        }
    };

    // --- CORE LOGIC: SCANNING & REMOVAL ---
    const getNextPageUrl = (doc, currentUrl, currentPage) => {
        const isDisabled = (el) => el.classList.contains('disabled') || el.getAttribute('aria-disabled') === 'true';

        const explicitNext = doc.querySelector('.pagebtn.next');
        if (explicitNext) {
            if (isDisabled(explicitNext)) return null;
            const href = explicitNext.getAttribute('href');
            if (href && !href.startsWith('javascript:')) {
                return new URL(href, currentUrl.href).href;
            }
            const fallbackUrl = new URL(currentUrl.href);
            fallbackUrl.searchParams.set('p', currentPage + 1);
            return fallbackUrl.href;
        }

        const links = Array.from(doc.querySelectorAll('a[href]'));
        let nextByLabel = null;
        for (const link of links) {
            if (isDisabled(link)) continue;
            const href = link.getAttribute('href');
            if (!href || href.startsWith('#') || href.startsWith('javascript:')) continue;

            let resolved;
            try {
                resolved = new URL(href, currentUrl.href);
            } catch (e) {
                continue;
            }

            if (resolved.origin !== currentUrl.origin || resolved.pathname !== currentUrl.pathname) {
                continue;
            }
            if (resolved.href === currentUrl.href) continue;

            const pParam = Number(resolved.searchParams.get('p'));
            const pageParam = Number(resolved.searchParams.get('page'));
            if (pParam === currentPage + 1 || pageParam === currentPage + 1) {
                return resolved.href;
            }

            const text = link.textContent.replace(/\s+/g, ' ').trim();
            if (!nextByLabel && /^(?:next(?:\s*[>›»])?|[>›»])$/i.test(text)) {
                nextByLabel = resolved.href;
            }
        }
        if (nextByLabel) return nextByLabel;

        const nextControl = Array.from(doc.querySelectorAll('a, button, .pagebtn')).find((el) => {
            if (isDisabled(el)) return false;
            const text = el.textContent.replace(/\s+/g, ' ').trim();
            return /^(?:next(?:\s*[>›»])?|[>›»])$/i.test(text);
        });
        if (nextControl) {
            const action = `${nextControl.getAttribute('href') || ''} ${nextControl.getAttribute('onclick') || ''}`;
            const paramMatch = /[?&](p|page)=(\d+)/i.exec(action);
            const fallbackUrl = new URL(currentUrl.href);
            if (paramMatch) {
                fallbackUrl.searchParams.set(paramMatch[1], paramMatch[2]);
            } else {
                fallbackUrl.searchParams.set('p', currentPage + 1);
            }
            if (fallbackUrl.href !== currentUrl.href) {
                return fallbackUrl.href;
            }
        }

        return null;
    };

    const buildKeywordRegex = (list) => {
        if (!Array.isArray(list) || list.length === 0) return null;
        const patterns = list
            .map((item) => item.trim())
            .filter(Boolean)
            .map((item) => {
                const escaped = item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const prefix = /^\w/.test(item) ? '\\b' : '';
                const suffix = /\w$/.test(item) ? '\\b' : '';
                return `${prefix}${escaped}${suffix}`;
            });
        return patterns.length > 0 ? new RegExp(`(?:${patterns.join('|')})`, 'i') : null;
    };

    const parseTableForDetails = (tableElement, dateRange = null) => {
        const foundLicenses = [];
        let lastLicenseDate = null;
        let dataRowCount = 0;
        let removableRowCount = 0;
        if (!tableElement) return { foundLicenses, lastLicenseDate, dataRowCount, removableRowCount };

        const { keywords, exclusions } = state.settings;

        const keywordRegex = buildKeywordRegex(keywords);
        const exclusionRegex = buildKeywordRegex(exclusions);

        const startDate = dateRange?.startDate ?? parseInputDate(document.getElementById('start-date-input'));
        const endDate = dateRange?.endDate ?? parseInputDate(document.getElementById('end-date-input'), true);
        const hasDateFilter = Boolean(startDate || endDate);

        for (const row of tableElement.rows) {
            if (!row.querySelector('td')) continue; // Skip header rows
            dataRowCount++;

            const dateText = row.cells[0]?.textContent?.trim();
            const licenseDate = parseSteamDate(dateText);
            if (licenseDate) {
                lastLicenseDate = licenseDate;
            } else if (hasDateFilter) {
                continue; // Skip rows without a parseable date when filtering by date
            }

            if (startDate && licenseDate < startDate) continue;
            if (endDate && licenseDate > endDate) continue;

            const cell = row.cells[1];
            const cellText = cell?.textContent;
            if (!cellText) continue;

            const link =
                cell.querySelector('a[href*="RemoveFreeLicense"]') || row.querySelector('a[href*="RemoveFreeLicense"]');
            const linkHref = link?.getAttribute('href') || link?.href || '';
            const packageIdMatch = link ? /RemoveFreeLicense\s*\(\s*(\d+)/.exec(linkHref) : null;
            if (!packageIdMatch) continue;
            removableRowCount++;

            if (exclusionRegex && exclusionRegex.test(cellText)) {
                continue;
            }

            let isMatch = false;
            if (keywords.length === 0) {
                isMatch = true;
            } else if (keywordRegex && keywordRegex.test(cellText)) {
                isMatch = true;
            }

            if (!isMatch) continue;

            const packageId = packageIdMatch[1];
            const cleanText = cellText.trim().replace(/[\r\n\t]+/g, ' ');
            const licenseType = detectLicenseType(cleanText);
            const details = `${cleanText} (Acquired: ${dateText || 'Unknown date'}, Package ID: ${packageId})`;
            foundLicenses.push({ packageId, details, type: licenseType });
        }
        return { foundLicenses, lastLicenseDate, dataRowCount, removableRowCount };
    };

    // A delay that Cancel can end early.
    const wait = (ms) =>
        new Promise((resolve) => {
            if (!state.isCleaning) return resolve();
            const timer = setTimeout(resolve, ms);
            state.cancelWait = () => {
                clearTimeout(timer);
                resolve();
            };
        });

    const warnBeforeUnload = (event) => {
        event.preventDefault();
        event.returnValue = '';
    };

    const removeNextPackage = async (licensesToRemove, i, progressBar, statusText) => {
        if (i >= licensesToRemove.length || !state.isCleaning) {
            state.isCleaning = false;
            updateUICleanupFinished();
            return;
        }

        const license = licensesToRemove[i];
        const progress = ((i + 1) / licensesToRemove.length) * 100;
        document.title = `${i + 1}/${licensesToRemove.length} - ${state.pageTitle}`;

        let statusMessage = `Removing: ${license.details}`;
        statusMessage += ` (ETA: ${calculateETA(licensesToRemove.length - i, state.settings.removalDelay)})`;

        try {
            updateProgressBar(progressBar, statusText, progress, statusMessage);
            const response = await fetch('https://store.steampowered.com/account/removelicense', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
                body: `sessionid=${encodeURIComponent(window.g_sessionID)}&packageid=${license.packageId}`,
            });

            if (!response.ok) throw new Error(`HTTP Status ${response.status}`);
            const data = await response.json();

            if (data.success === 84) {
                updateProgressBar(
                    progressBar,
                    statusText,
                    progress,
                    'Rate limited. Retrying in 30s...',
                    'var(--steam-warning)',
                );
                await wait(30000);
                removeNextPackage(licensesToRemove, i, progressBar, statusText); // Retry same package
            } else if (data.success) {
                state.removedDetails.push(license.details);
                if (i + 1 < licensesToRemove.length) {
                    const totalCount = licensesToRemove.length;
                    const removedCount = state.removedDetails.length; // This will be i + 1
                    const delayInSeconds = state.settings.removalDelay / 1000;
                    let delayMessage = `Removed ${removedCount} of ${totalCount}. Waiting ${delayInSeconds}s for next removal...`;
                    delayMessage += ` (ETA: ${calculateETA(totalCount - i, state.settings.removalDelay)})`;
                    updateProgressBar(progressBar, statusText, progress, delayMessage);
                    await wait(state.settings.removalDelay);
                }
                removeNextPackage(licensesToRemove, i + 1, progressBar, statusText); // Next package
            } else {
                throw new Error(data.error || 'Unknown response from Steam API.');
            }
        } catch (error) {
            console.error(`Network or parsing error for ${license.packageId}: ${error}`);
            updateProgressBar(
                progressBar,
                statusText,
                progress,
                'Network error. Retrying in 30s...',
                'var(--steam-error)',
            );
            await wait(30000);
            removeNextPackage(licensesToRemove, i, progressBar, statusText); // Retry same package
        }
    };

    const startCleanup = (licensesToRemove) => {
        if (!window.g_sessionID) {
            showInfoModal(
                'Error: Not Logged In',
                'Could not find a valid Steam session ID. Please make sure you are fully logged into store.steampowered.com and refresh the page.',
            );
            return;
        }

        if (licensesToRemove.length > state.settings.largeOperationThreshold) {
            showLargeOperationModal(licensesToRemove);
            return;
        }

        startActualCleanup(licensesToRemove);
    };

    const startActualCleanup = (licensesToRemove) => {
        const mainContainer = document.getElementById('cleanup-controls');
        document.getElementById('scan-button').disabled = true;
        document.getElementById('dry-run-button').disabled = true;

        const { progressBarContainer, progressBar, statusText } = createProgressBar();
        mainContainer.appendChild(progressBarContainer);
        const cancelButton = createCancelButton();
        mainContainer.appendChild(cancelButton);

        state.isCleaning = true;
        state.removedDetails = []; // Reset for this run
        state.backupData = licensesToRemove.map((lic) => ({ ...lic })); // Create backup

        state.pageTitle = document.title;
        window.addEventListener('beforeunload', warnBeforeUnload);

        removeNextPackage(licensesToRemove, 0, progressBar, statusText);
    };

    const startDryRun = async () => {
        await scanAllPages(false);

        if (state.scannedLicenses.length > 0) {
            showDryRunModal();
        }
    };

    const scanAllPages = async (showReview = true) => {
        const filterSelect = document.getElementById('license-type-filter');
        if (filterSelect) {
            state.settings.licenseTypeFilter = filterSelect.value;
        }

        let scanCancelled = false;
        const { modal, statusElement } = showWorkingModal(
            'Scanning Licenses',
            'Please wait while all license pages are scanned. This may take a moment.',
            [
                {
                    text: 'Cancel Scan',
                    class: 'cancel-button',
                    closes: false,
                    onClick: () => {
                        scanCancelled = true;
                        statusElement.textContent = 'Cancelling scan...';
                    },
                },
            ],
        );

        const startDate = parseInputDate(document.getElementById('start-date-input'));
        const endDate = parseInputDate(document.getElementById('end-date-input'), true);

        const allLicenses = [];
        const existingIds = new Set();
        const startUrl = new URL(window.location.href);
        startUrl.searchParams.delete('p');
        startUrl.searchParams.delete('page');
        startUrl.searchParams.delete('start');

        let currentUrl = startUrl;
        const visitedUrls = new Set();
        let page = 1;
        let hasMorePages = true;
        let pagesScanned = 0;
        let totalDataRows = 0;
        let totalRemovableRows = 0;

        while (hasMorePages && !scanCancelled) {
            statusElement.textContent = `Scanning Page ${page}... (${allLicenses.length} match(es) found)`;
            visitedUrls.add(currentUrl.href);
            try {
                const response = await fetch(currentUrl.href);
                if (!response.ok) {
                    hasMorePages = false;
                    continue;
                }

                const text = await response.text();
                const doc = new DOMParser().parseFromString(text, 'text/html');
                const table = doc.querySelector('.account_table');
                const { foundLicenses, lastLicenseDate, dataRowCount, removableRowCount } = parseTableForDetails(
                    table,
                    { startDate, endDate },
                );
                pagesScanned++;
                totalDataRows += dataRowCount;
                totalRemovableRows += removableRowCount;
                let licensesOnPage = foundLicenses;

                if (state.settings.licenseTypeFilter !== 'all') {
                    licensesOnPage = licensesOnPage.filter(
                        (license) => license.type === state.settings.licenseTypeFilter,
                    );
                }

                licensesOnPage.forEach((license) => {
                    if (!existingIds.has(license.packageId)) {
                        allLicenses.push(license);
                        existingIds.add(license.packageId);
                    }
                });

                const hasDataRows = Boolean(table && table.querySelector('td'));
                const passedStartDate = Boolean(startDate && lastLicenseDate && lastLicenseDate < startDate);
                const nextUrl = !hasDataRows || passedStartDate ? null : getNextPageUrl(doc, currentUrl, page);

                if (!nextUrl || visitedUrls.has(nextUrl)) {
                    hasMorePages = false;
                } else {
                    currentUrl = new URL(nextUrl);
                    page++;
                }
            } catch (error) {
                console.error(`Failed to fetch page ${page}:`, error);
                hasMorePages = false;
            }
        }

        const scanStats = {
            pagesScanned,
            totalDataRows,
            totalRemovableRows,
            startDate,
            endDate,
        };
        console.log('[Steam License Cleanup] Scan finished:', scanStats, 'Matches:', allLicenses.length);

        document.body.removeChild(modal); // Close scanning modal
        if (scanCancelled) {
            state.scannedLicenses = [];
            return;
        }
        state.scannedLicenses = allLicenses;
        if (showReview !== false || allLicenses.length === 0) {
            showReviewModal(scanStats);
        }
    };

    // --- UI & MODALS ---
    const createButton = (id, text, title, onClick) => {
        const button = document.createElement('button');
        button.id = id;
        button.textContent = text;
        button.title = title;
        button.className = 'steam-cleanup-button';
        button.addEventListener('click', onClick);
        return button;
    };

    const createCancelButton = () => {
        const button = createButton(
            'cancel-button',
            'Cancel',
            'Stop the cleanup process',
            () => {
                state.isCleaning = false;
                state.cancelWait?.();
            },
        );
        button.classList.add('cancel-button');
        return button;
    };

    const createProgressBar = () => {
        const progressBarContainer = document.createElement('div');
        progressBarContainer.className = 'progress-bar-container';
        const progressBar = document.createElement('div');
        progressBar.className = 'progress-bar';
        const statusText = document.createElement('div');
        statusText.className = 'progress-status-text';
        progressBarContainer.append(progressBar, statusText);
        return { progressBarContainer, progressBar, statusText };
    };

    const updateProgressBar = (progressBar, statusText, progress, text, color = 'var(--steam-blue)') => {
        if (!progressBar) return;
        progressBar.style.width = `${progress}%`;
        progressBar.textContent = `${Math.round(progress)}%`;
        progressBar.style.backgroundColor = color;
        statusText.textContent = text;
    };

    const showModal = (title, content, buttons, isClosable = true) => {
        const modalOverlay = document.createElement('div');
        modalOverlay.className = 'modal-overlay';
        const modalContent = document.createElement('div');
        modalContent.className = 'modal-content';
        modalContent.innerHTML = `<div class="modal-header"><h2>${title}</h2></div><div class="modal-body">${content}</div>`;
        const footer = document.createElement('div');
        footer.className = 'modal-footer';

        buttons.forEach((btnInfo) => {
            const button = createButton(btnInfo.id || '', btnInfo.text, '', () => {
                if (btnInfo.onClick) btnInfo.onClick();
                if (btnInfo.closes) document.body.removeChild(modalOverlay);
            });
            if (btnInfo.class) button.classList.add(btnInfo.class);
            footer.appendChild(button);
        });

        if (isClosable) {
            const closeButton = createButton('modal-close', 'Close', 'Close this dialog', () =>
                document.body.removeChild(modalOverlay),
            );
            footer.appendChild(closeButton);
        }

        modalContent.appendChild(footer);
        modalOverlay.appendChild(modalContent);
        document.body.appendChild(modalOverlay);
        return modalOverlay;
    };

    const showInfoModal = (title, message) => {
        showModal(title, `<p>${message}</p>`, []);
    };

    const showWorkingModal = (title, initialMessage, buttons = []) => {
        const content = `<p>${initialMessage}</p><p id="working-status" style="font-weight: bold; text-align: center; margin-top: 15px;"></p>`;
        const modal = showModal(title, content, buttons, false);
        const statusElement = modal.querySelector('#working-status');
        return { modal, statusElement };
    };

    const exportRemovedLicenses = () => {
        if (state.removedDetails.length === 0) return;
        const textToSave = state.removedDetails.join('\n');
        const blob = new Blob([textToSave], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const date = new Date().toISOString().slice(0, 10);
        a.download = `steam_removed_licenses_${date}.txt`;
        document.body.appendChild(a); // Required for Firefox compatibility
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const showSettingsModal = () => {
        const scriptVersion = getScriptVersion();
        const content = `
            <div style="background-color: rgba(102, 192, 244, 0.1); border: 1px solid var(--steam-blue); border-radius: 5px; padding: 15px; margin-bottom: 20px;">
                <p style="margin: 0 0 5px 0; color: var(--steam-blue); font-weight: bold;">Steam License Cleanup</p>
                <p style="margin: 0; color: var(--steam-light-text);">Version: <strong>${scriptVersion}</strong></p>
            </div>
            <p><strong>Inclusion Keywords (one per line or comma-separated):</strong><br>Licenses containing these words will be selected for removal.</p>
            <textarea id="keywords-textarea" class="modal-textarea">${state.settings.keywords.join(', ')}</textarea>
            <p><strong>Exclusion Keywords (one per line or comma-separated):</strong><br>Licenses containing these words will be protected, even if they match inclusion keywords.</p>
            <textarea id="exclusions-textarea" class="modal-textarea">${state.settings.exclusions.join(', ')}</textarea>
            <p style="color: var(--steam-warning);"><strong>Warning:</strong> If both keyword fields above are empty, the script will select ALL removable licenses within the chosen date range for review.</p>
            <hr style="border-color: #3a4b5e; margin: 20px 0;">
            <p><strong>Delay Between Removals (seconds):</strong><br>A delay after each removal to prevent API errors. 60 = 1 minute. Default is 600 (10 minutes).</p>
            <input type="number" id="delay-input" class="modal-input" min="1" value="${state.settings.removalDelay / 1000}">
        `;
        const parseInput = (text) =>
            text
                .split(/[,\n]/)
                .map((k) => k.trim())
                .filter(Boolean);

        const debouncedSave = debounce(() => {
            state.settings.keywords = parseInput(document.getElementById('keywords-textarea').value);
            state.settings.exclusions = parseInput(document.getElementById('exclusions-textarea').value);
            state.settings.removalDelay =
                Math.max(0, parseInt(document.getElementById('delay-input').value, 10)) * 1000 || DEFAULTS.removalDelay;
            saveSettings();
        }, state.settings.autoSaveDelay);

        const buttons = [
            {
                text: 'Save',
                closes: true,
                onClick: () => {
                    state.settings.keywords = parseInput(document.getElementById('keywords-textarea').value);
                    state.settings.exclusions = parseInput(document.getElementById('exclusions-textarea').value);
                    state.settings.removalDelay =
                        Math.max(0, parseInt(document.getElementById('delay-input').value, 10)) * 1000 || DEFAULTS.removalDelay;
                    saveSettings();
                },
            },
            {
                text: 'Reset to Default',
                closes: false,
                onClick: () => {
                    state.settings = JSON.parse(JSON.stringify(DEFAULTS));
                    document.getElementById('keywords-textarea').value = state.settings.keywords.join(', ');
                    document.getElementById('exclusions-textarea').value = state.settings.exclusions.join(', ');
                    document.getElementById('delay-input').value = state.settings.removalDelay / 1000;
                },
            },
        ];

        const modal = showModal('Cleanup Settings', content, buttons);

        const keywordsTextarea = modal.querySelector('#keywords-textarea');
        const exclusionsTextarea = modal.querySelector('#exclusions-textarea');
        const delayInput = modal.querySelector('#delay-input');

        keywordsTextarea.addEventListener('input', debouncedSave);
        exclusionsTextarea.addEventListener('input', debouncedSave);
        delayInput.addEventListener('input', debouncedSave);
    };

    const showReviewModal = (scanStats = null) => {
        if (state.scannedLicenses.length === 0) {
            const filterSelect = document.getElementById('license-type-filter');
            const typeLabel =
                filterSelect?.options?.[filterSelect.selectedIndex]?.text || state.settings.licenseTypeFilter;
            const keywordsLabel =
                state.settings.keywords.length > 0
                    ? state.settings.keywords.join(', ')
                    : 'None (matching all removable licenses)';
            const formatDate = (d) => (d ? d.toLocaleDateString() : null);
            const dateLabel =
                scanStats?.startDate || scanStats?.endDate
                    ? `${formatDate(scanStats.startDate) || 'Beginning'} → ${formatDate(scanStats.endDate) || 'Latest'}`
                    : 'Full scan (all dates)';

            const statsHtml = scanStats
                ? `
                <div style="background-color: rgba(102, 192, 244, 0.08); border: 1px solid var(--steam-border-color); border-radius: 6px; padding: 14px 16px; margin: 14px 0;">
                    <div style="display: flex; gap: 20px; flex-wrap: wrap; margin-bottom: 10px;">
                        <div><span style="opacity: 0.75;">Pages scanned:</span> <strong>${scanStats.pagesScanned}</strong></div>
                        <div><span style="opacity: 0.75;">License rows:</span> <strong>${scanStats.totalDataRows}</strong></div>
                        <div><span style="opacity: 0.75;">Removable free licenses:</span> <strong>${scanStats.totalRemovableRows}</strong></div>
                    </div>
                    <div style="border-top: 1px solid var(--steam-border-color); padding-top: 10px; font-size: 13px; line-height: 1.6;">
                        <div><strong>Date Range:</strong> ${dateLabel}</div>
                        <div><strong>License Type:</strong> ${typeLabel}</div>
                        <div><strong>Inclusion Keywords:</strong> ${keywordsLabel}</div>
                    </div>
                </div>
                ${scanStats.totalRemovableRows > 0 ? `<p style="color: var(--steam-warning); margin: 0;"><strong>Tip:</strong> ${scanStats.totalRemovableRows} removable license(s) were found, but none matched your active filters. Clear <strong>Inclusion Keywords</strong> in Settings to include all removable free licenses.</p>` : ''}
            `
                : '';

            showModal(
                'Scan Complete',
                `<p style="margin-top: 0;">No removable licenses matching your criteria were found.</p>${statsHtml}`,
                [
                    {
                        text: 'Open Settings',
                        closes: true,
                        onClick: showSettingsModal,
                    },
                ],
            );
            return;
        }
        const listItems = state.scannedLicenses
            .map(
                (lic, index) =>
                    `<li><label><input type="checkbox" class="license-checkbox" data-index="${index}" checked> ${lic.details}</label></li>`,
            )
            .join('');

        const content = `
            <p>Found <strong>${state.scannedLicenses.length}</strong> license(s) matching your criteria. Review the list below and uncheck any you wish to keep.</p>
            <div class="review-controls">
                <button class="steam-cleanup-button" id="select-all">Select All</button>
                <button class="steam-cleanup-button" id="deselect-all">Deselect All</button>
            </div>
            <ul id="review-list">${listItems}</ul>
        `;
        const buttons = [
            {
                text: `Remove Selected (0)`,
                id: 'review-proceed-button',
                closes: true,
                onClick: () => {
                    const selectedLicenses = [];
                    document.querySelectorAll('.license-checkbox:checked').forEach((cb) => {
                        selectedLicenses.push(state.scannedLicenses[cb.dataset.index]);
                    });
                    if (selectedLicenses.length > 0) showConfirmModal(selectedLicenses);
                },
            },
        ];
        const modal = showModal('Review Licenses to Remove', content, buttons);
        const proceedBtn = modal.querySelector('#review-proceed-button');
        const checkboxes = modal.querySelectorAll('.license-checkbox');
        const updateCount = () => {
            const count = modal.querySelectorAll('.license-checkbox:checked').length;
            proceedBtn.textContent = `Remove Selected (${count})`;
            proceedBtn.disabled = count === 0;
        };
        checkboxes.forEach((cb) => cb.addEventListener('change', updateCount));
        modal.querySelector('#select-all').addEventListener('click', () => {
            checkboxes.forEach((cb) => (cb.checked = true));
            updateCount();
        });
        modal.querySelector('#deselect-all').addEventListener('click', () => {
            checkboxes.forEach((cb) => (cb.checked = false));
            updateCount();
        });
        updateCount();
    };

    const showConfirmModal = (selectedLicenses) => {
        const content = `<p>You are about to permanently remove <strong>${selectedLicenses.length}</strong> license(s). This action cannot be undone. Are you sure?</p>`;
        const buttons = [
            {
                text: 'Yes, Clean Up',
                closes: true,
                onClick: () => startCleanup(selectedLicenses),
            },
        ];
        showModal('Confirm Cleanup', content, buttons);
    };

    const showLargeOperationModal = (selectedLicenses) => {
        const content = `
            <div style="background-color: rgba(255, 204, 0, 0.1); border: 1px solid var(--steam-warning); border-radius: 5px; padding: 15px; margin-bottom: 15px;">
                <p style="color: var(--steam-warning); font-weight: bold; margin: 0;">Large Operation Warning</p>
            </div>
            <p>You are about to remove <strong>${selectedLicenses.length}</strong> licenses, which is a large operation.</p>
            <p><strong>This will take approximately:</strong></p>
            <ul>
                <li>At least ${calculateETA(selectedLicenses.length, state.settings.removalDelay)} (with ${state.settings.removalDelay / 1000}s delays)</li>
                <li>Up to several hours if rate-limited</li>
            </ul>
            <p style="color: var(--steam-warning);"><strong>Are you absolutely sure you want to proceed?</strong></p>
        `;
        const buttons = [
            {
                text: 'Yes, Proceed with Large Operation',
                closes: true,
                onClick: () => startActualCleanup(selectedLicenses),
            },
        ];
        showModal('Large Operation Confirmation', content, buttons);
    };

    const showDryRunModal = () => {
        const typeBreakdown = {};
        state.scannedLicenses.forEach((license) => {
            typeBreakdown[license.type] = (typeBreakdown[license.type] || 0) + 1;
        });

        const typeSummary = Object.entries(typeBreakdown)
            .map(([type, count]) => `<li><strong>${count}</strong> ${type}${count !== 1 ? 's' : ''}</li>`)
            .join('');

        const previewItems = state.scannedLicenses
            .slice(0, 10)
            .map((lic) => `<li>${lic.details}</li>`)
            .join('');

        const content = `
            <div style="background-color: rgba(102, 192, 244, 0.1); border: 1px solid var(--steam-blue); border-radius: 5px; padding: 15px; margin-bottom: 15px;">
                <p style="color: var(--steam-blue); font-weight: bold; margin: 0;">Dry Run Preview</p>
            </div>
            <p><strong>Would remove ${state.scannedLicenses.length} license(s):</strong></p>
            <ul style="margin-bottom: 15px;">${typeSummary}</ul>
            <p><strong>Preview (first 10):</strong></p>
            <ul style="max-height: 200px; overflow-y: auto; margin-bottom: 15px;">${previewItems}</ul>
            ${state.scannedLicenses.length > 10 ? `<p><em>... and ${state.scannedLicenses.length - 10} more</em></p>` : ''}
            <p style="color: var(--steam-blue); font-weight: bold;">This is a preview only - no licenses will be removed.</p>
        `;
        const buttons = [
            {
                text: 'Proceed with Actual Cleanup',
                closes: true,
                onClick: () => {
                    if (state.scannedLicenses.length > 0) {
                        showConfirmModal(state.scannedLicenses);
                    }
                },
            },
        ];
        showModal('Dry Run Results', content, buttons);
    };

    const showSummaryModal = () => {
        const listItems = state.removedDetails.map((d) => `<li>${d}</li>`).join('');
        let content = `<p>Cleanup complete. Successfully removed <strong>${state.removedDetails.length}</strong> license(s).</p>`;

        if (state.removedDetails.length > 0) {
            content += `<ul>${listItems}</ul>`;
        }

        if (state.backupData.length > 0) {
            content += `
                <div style="background-color: rgba(102, 192, 244, 0.1); border: 1px solid var(--steam-blue); border-radius: 5px; padding: 15px; margin-top: 15px;">
                    <p style="color: var(--steam-blue); font-weight: bold; margin: 0 0 10px 0;">Backup Available</p>
                    <p>A backup of the removed licenses has been stored. If you need to restore any licenses, you can find the backup data in your browser's developer console under 'steamLicenseCleanupBackup'.</p>
                </div>
            `;
        }

        const buttons = [
            {
                text: 'Export List',
                closes: false,
                id: 'export-button',
                onClick: exportRemovedLicenses,
            },
            {
                text: 'Refresh Page',
                closes: true,
                onClick: () => window.location.reload(),
            },
        ];

        const modal = showModal('Cleanup Summary', content, buttons);
        if (state.removedDetails.length === 0) {
            modal.querySelector('#export-button').style.display = 'none';
        }
    };

    const updateUICleanupFinished = () => {
        window.removeEventListener('beforeunload', warnBeforeUnload);
        document.title = state.pageTitle;
        document.querySelector('.progress-bar-container')?.remove();
        document.getElementById('cancel-button')?.remove();
        document.getElementById('scan-button').disabled = false;
        document.getElementById('dry-run-button').disabled = false;
        showSummaryModal();
    };

    // --- INITIALIZATION ---
    const init = () => {
        addGlobalStyle();
        loadSettings();
        const pageContent = document.querySelector('.page_content_ctn');
        if (!pageContent) {
            console.error('Page content container not found.');
            return;
        }

        const controlsContainer = document.createElement('div');
        controlsContainer.className = 'cleanup-controls-container';
        controlsContainer.id = 'cleanup-controls';

        const dateRangeContainer = document.createElement('div');
        dateRangeContainer.className = 'controls-row';
        dateRangeContainer.innerHTML = `
            <label for="start-date-input">Start Date:</label>
            <input type="date" id="start-date-input">
            <label for="end-date-input">End Date:</label>
            <input type="date" id="end-date-input">
        `;
        dateRangeContainer.querySelectorAll('input').forEach((input) => {
            const key = `steamLicenseCleanup:${input.id}`;
            input.value = localStorage.getItem(key) || '';
            input.addEventListener('change', () => localStorage.setItem(key, input.value));
        });
        controlsContainer.appendChild(dateRangeContainer);

        const filterContainer = document.createElement('div');
        filterContainer.className = 'controls-row';
        filterContainer.innerHTML = `
            <label for="license-type-filter">License Type:</label>
            <select id="license-type-filter">
                <option value="all">All Types</option>
                <option value="game">Games</option>
                <option value="dlc">DLC</option>
                <option value="soundtrack">Soundtracks</option>
                <option value="demo">Demos</option>
            </select>
        `;
        controlsContainer.appendChild(filterContainer);

        const scanButton = createButton(
            'scan-button',
            'Scan for Removable Licenses',
            'Scans all pages for licenses matching your criteria',
            scanAllPages,
        );
        const dryRunButton = createButton(
            'dry-run-button',
            'Dry Run (Preview)',
            'Preview what would be removed without actually removing anything',
            startDryRun,
        );
        const settingsButton = createButton(
            'settings-button',
            'Settings',
            'Customize keywords, exclusions, and delay',
            showSettingsModal,
        );

        controlsContainer.append(scanButton, dryRunButton, settingsButton);
        pageContent.parentNode.insertBefore(controlsContainer, pageContent);
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
