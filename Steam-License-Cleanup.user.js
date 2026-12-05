// ==UserScript==
// @name         Steam License Cleanup
// @namespace    https://github.com/PatrickJnr/Steam-License-Cleanup/
// @version      2.2.1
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
        largeOperationThreshold: 50, // Show extra confirmation for operations over this size
        licenseTypeFilter: 'all', // "all", "game", "dlc", "soundtrack", "demo"
        lookupApps: true, // Ask Steam for each match's App ID and real type (slower)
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
        skippedDetails: [],
        scannedLicenses: [], // Holds { packageId, details, type }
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
                margin: 0 auto 20px;
                max-width: 940px;
                padding: 0 16px 14px;
                background-color: rgba(0, 0, 0, 0.2);
                border: 1px solid var(--steam-border-color);
                border-radius: 4px;
            }
            .cleanup-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                padding: 8px 0;
                margin-bottom: 14px;
                border-bottom: 1px solid var(--steam-border-color);
            }
            .cleanup-title {
                color: var(--steam-blue);
                font-size: 16px;
                font-weight: bold;
            }
            .controls-row {
                margin-bottom: 12px;
                display: flex;
                justify-content: center;
                align-items: center;
                gap: 10px;
                flex-wrap: wrap;
            }
            .controls-row input[type="date"], .controls-row select {
                box-sizing: border-box;
                height: 36px;
                color-scheme: dark;
            }
            .link-button {
                background: none;
                border: 0;
                padding: 0 4px;
                margin-right: 14px;
                color: var(--steam-blue);
                text-decoration: underline;
                cursor: pointer;
            }
            .link-button:disabled {
                opacity: 0.4;
                cursor: default;
            }
            #settings-summary {
                display: flex;
                justify-content: center;
                flex-wrap: wrap;
                gap: 8px;
                padding-bottom: 14px;
                margin-bottom: 8px;
                border-bottom: 1px solid var(--steam-border-color);
            }
            .summary-tag {
                background: rgba(102, 192, 244, 0.12);
                border-radius: 4px;
                padding: 2px 10px;
                color: var(--steam-light-text);
                font-size: 12px;
            }
            .type-tag {
                margin-right: 8px;
                flex-shrink: 0;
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
                padding: 10px 14px 12px;
                box-sizing: border-box;
                line-height: 1.5;
            }
            .progress-track {
                position: relative;
                height: 22px;
                background: rgba(0, 0, 0, 0.35);
                border-radius: 3px;
                overflow: hidden;
            }
            .progress-bar {
                width: 0%;
                height: 100%;
                background-color: var(--steam-blue);
                transition: width 0.3s ease-in-out, background-color 0.3s;
            }
            .progress-label {
                position: absolute;
                inset: 0;
                text-align: center;
                line-height: 22px;
                color: var(--steam-white-text);
                font-weight: bold;
                text-shadow: 0 0 3px #000, 0 0 3px #000;
            }
            .progress-headline {
                text-align: center;
                margin-top: 8px;
                font-size: 15px;
                font-weight: bold;
            }
            .progress-detail {
                text-align: center;
                margin-top: 6px;
                font-size: 12px;
                color: var(--steam-light-text);
                opacity: 0.7;
            }
            .progress-license {
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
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
                padding: 30px; border: 1px solid var(--steam-blue); border-radius: 4px;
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
            .modal-input {
                width: 120px;
            }
            .modal-input.modal-textarea {
                box-sizing: border-box;
                width: 100%;
                height: 80px;
                margin-bottom: 15px;
                resize: vertical;
            }
            .settings-label {
                display: block;
                font-weight: bold;
                margin-bottom: 2px;
            }
            .settings-hint {
                font-size: 12px;
                font-weight: normal;
                opacity: 0.7;
                margin: 0 0 6px 0;
            }
            .steam-cleanup-button.footer-left {
                float: left;
            }
            .steam-cleanup-button.primary-button {
                background: var(--steam-blue);
                color: var(--steam-dark);
                font-weight: bold;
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
            .modal-input#review-search {
                box-sizing: border-box;
                width: 100%;
            }
            #review-list.static-list label {
                cursor: default;
                background: none;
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
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(inputEl?.value || '');
        if (!match) return null;
        const [year, month, day] = match.slice(1).map(Number);
        return endOfDay ? new Date(year, month - 1, day, 23, 59, 59, 999) : new Date(year, month - 1, day);
    };

    // Whole words only: "Ghost" is not an OST and "Demon" is not a demo.
    const detectLicenseType = (licenseText) => {
        if (/\b(soundtracks?|ost)\b/i.test(licenseText)) return 'soundtrack';
        if (/\b(dlc|downloadable content)\b/i.test(licenseText)) return 'dlc';
        if (/\b(demo|trial)\b/i.test(licenseText)) return 'demo';
        return 'game'; // Default to game for everything else
    };

    const escapeHtml = (text) =>
        String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

    const listHtml = (items) => items.map((d) => `<li>${escapeHtml(d)}</li>`).join('');

    // "?" marks a type guessed from the name rather than reported by Steam.
    const typeTag = ({ type, verified }) =>
        `<span class="summary-tag type-tag">${escapeHtml(type)}${verified ? '' : '?'}</span>`;

    const formatDuration = (etaMs) => {
        const hours = Math.floor(etaMs / (1000 * 60 * 60));
        const minutes = Math.floor((etaMs % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((etaMs % (1000 * 60)) / 1000);

        if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
        if (hours > 0) return `${hours}h ${minutes}m`;
        if (minutes > 0) return `${minutes}m ${seconds}s`;
        return `${seconds}s`;
    };

    // Time left is the waits between removals; rate-limit retries are not predictable.
    const calculateETA = (remaining, delayMs) => formatDuration(Math.max(0, remaining - 1) * delayMs);

    const getScriptVersion = () => (typeof GM_info !== 'undefined' && GM_info.script?.version) || '2.2.1';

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

    // Packages Steam answered with error 29: already removed, but still listed with a remove link.
    const GONE_KEY = 'steamLicenseCleanupGone';
    const loadGone = () => {
        try {
            return new Set(JSON.parse(localStorage.getItem(GONE_KEY)) || []);
        } catch (e) {
            return new Set();
        }
    };
    const rememberGone = (packageId) => {
        try {
            localStorage.setItem(GONE_KEY, JSON.stringify([...loadGone().add(packageId)]));
        } catch (e) {
            console.error('Failed to save removed package:', e);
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

    const parseTableForDetails = (tableElement, { startDate, endDate }) => {
        const foundLicenses = [];
        let lastLicenseDate = null;
        let dataRowCount = 0;
        let removableRowCount = 0;
        if (!tableElement) return { foundLicenses, lastLicenseDate, dataRowCount, removableRowCount };

        const { keywords, exclusions } = state.settings;

        const keywordRegex = buildKeywordRegex(keywords);
        const exclusionRegex = buildKeywordRegex(exclusions);

        const hasDateFilter = Boolean(startDate || endDate);
        const gone = loadGone();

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
            if (!cell) continue;
            // Drop Steam's "Remove" link so it isn't read as part of the license name.
            const nameCell = cell.cloneNode(true);
            nameCell.querySelectorAll('a[href*="RemoveFreeLicense"]').forEach((a) => a.remove());
            const cellText = nameCell.textContent.trim();
            if (!cellText) continue;

            const link =
                cell.querySelector('a[href*="RemoveFreeLicense"]') || row.querySelector('a[href*="RemoveFreeLicense"]');
            const linkHref = link?.getAttribute('href') || link?.href || '';
            const packageIdMatch = link ? /RemoveFreeLicense\s*\(\s*(\d+)/.exec(linkHref) : null;
            if (!packageIdMatch) continue;
            removableRowCount++;
            if (gone.has(packageIdMatch[1])) continue;

            if (exclusionRegex && exclusionRegex.test(cellText)) {
                continue;
            }

            if (keywords.length && !keywordRegex?.test(cellText)) continue;

            const packageId = packageIdMatch[1];
            const cleanText = cellText.replace(/[\r\n\t]+/g, ' ');
            const licenseType = detectLicenseType(cleanText);
            const details = `${cleanText} (Acquired: ${dateText || 'Unknown date'}, Package ID: ${packageId})`;
            foundLicenses.push({ packageId, details, type: licenseType, name: cleanText });
        }
        return { foundLicenses, lastLicenseDate, dataRowCount, removableRowCount };
    };

    // --- APP LOOKUP ---
    // The licenses page has no App ID, so it is found by exact name in the store search.
    const cleanName = (name) =>
        name.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

    // results: [{ appId, title }]. Returns null unless exactly one app has this name.
    const findAppId = (results, name) => {
        const wanted = cleanName(name);
        const ids = new Set(
            results.filter((r) => /^\d+$/.test(r.appId) && cleanName(r.title) === wanted).map((r) => r.appId),
        );
        return ids.size === 1 ? [...ids][0] : null;
    };

    // fetch() that waits out Steam's rate limit. Returns null if cancelled.
    const lookupFetch = async (url, isCancelled, report) => {
        while (!isCancelled()) {
            const response = await fetch(url);
            if (response.status !== 429 && response.status !== 403) {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response;
            }
            for (let left = 60; left > 0 && !isCancelled(); left--) {
                report(`Steam is limiting lookups, resuming in ${left}s`);
                await new Promise((resolve) => setTimeout(resolve, 1000));
            }
        }
        return null;
    };

    const lookupApp = async (name, isCancelled, report) => {
        const search = await lookupFetch(
            `/search/results/?l=english&ignore_preferences=1&term=${encodeURIComponent(cleanName(name))}`,
            isCancelled,
            report,
        );
        if (!search) return null;
        const doc = new DOMParser().parseFromString(await search.text(), 'text/html');
        const results = [...doc.querySelectorAll('a[data-ds-appid]')].map((a) => ({
            appId: a.dataset.dsAppid,
            title: a.querySelector('.title')?.textContent || '',
        }));
        const appId = findAppId(results, name);
        if (!appId) return null;

        const details = await lookupFetch(`/api/appdetails?appids=${appId}&l=english`, isCancelled, report);
        if (!details) return null;
        const type = (await details.json())?.[appId]?.data?.type;
        return { appId, type: type === 'music' ? 'soundtrack' : type };
    };

    // Replaces guessed types with Steam's where the app can be identified.
    const addAppInfo = async (licenses, isCancelled, report) => {
        const cacheKey = 'steamLicenseCleanupApps';
        let cache = {};
        try {
            cache = JSON.parse(localStorage.getItem(cacheKey)) || {};
        } catch (e) {
            console.error('Failed to load app cache:', e);
        }

        for (let i = 0; i < licenses.length && !isCancelled(); i++) {
            const license = licenses[i];
            const progress = `Looking up ${i + 1}/${licenses.length}`;
            report(progress);
            const key = cleanName(license.name);
            let app = cache[key];
            if (!app) {
                try {
                    app = await lookupApp(license.name, isCancelled, (note) => report(`${progress}. ${note}`));
                } catch (error) {
                    console.error(`Lookup failed for ${license.name}:`, error);
                }
                if (app?.type) {
                    cache[key] = app;
                    try {
                        localStorage.setItem(cacheKey, JSON.stringify(cache));
                    } catch (e) {
                        console.error('Failed to save app cache:', e);
                    }
                }
            }
            if (!app) continue;
            license.details = license.details.replace(/Package ID: \d+\)$/, (id) => `App ID: ${app.appId}, ${id}`);
            if (app.type) {
                // Steam files many soundtracks as DLC; keep the more specific name-based type.
                license.type = app.type === 'dlc' && license.type === 'soundtrack' ? 'soundtrack' : app.type;
                license.verified = true;
            }
        }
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

    // wait() that shows the time left, so long waits don't look frozen.
    const countdown = async (ms, render) => {
        const end = Date.now() + ms;
        const tick = () => render(formatDuration(Math.max(0, Math.ceil((end - Date.now()) / 1000) * 1000)));
        tick();
        const timer = setInterval(tick, 1000);
        await wait(ms);
        clearInterval(timer);
    };

    const warnBeforeUnload = (event) => {
        event.preventDefault();
        event.returnValue = '';
    };

    const removeNextPackage = async (licensesToRemove, i, ui, failures = 0) => {
        if (i >= licensesToRemove.length || !state.isCleaning) {
            state.isCleaning = false;
            updateUICleanupFinished();
            return;
        }

        const license = licensesToRemove[i];
        const total = licensesToRemove.length;
        document.title = `${i + 1}/${total} - ${state.pageTitle}`;

        // Redraws the whole panel; progress counts finished licenses, not the one in flight.
        const show = (headline, tone) => updateProgress(ui, total, license.details, headline, tone);

        try {
            show(`Removing · ETA ${calculateETA(total - i, state.settings.removalDelay)}`);
            const response = await fetch('https://store.steampowered.com/account/removelicense', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
                body: `sessionid=${encodeURIComponent(window.g_sessionID)}&packageid=${license.packageId}`,
            });

            // HTTP 429 is the same thing as Steam's code 84: rate limited.
            const rateLimited = response.status === 429;
            if (!rateLimited && !response.ok) throw new Error(`HTTP Status ${response.status}`);
            const data = rateLimited ? { success: 84 } : await response.json();

            if (data.success === 84) {
                await countdown(30000, (left) =>
                    show(`Rate limited · retrying in ${left}`, 'warning'),
                );
                removeNextPackage(licensesToRemove, i, ui, failures); // Retry same package
            } else if (data.success === 24) {
                state.isCleaning = false;
                alert('Steam refused the removal (error 24). Refresh the page, log in again, then rerun.');
                removeNextPackage(licensesToRemove, i, ui); // Finishes the run
            } else if (data.success === 29) {
                rememberGone(license.packageId);
                state.skippedDetails.push(`${license.details} - Steam error 29 (left out of later scans)`);
                if (i + 1 < licensesToRemove.length) {
                    await countdown(state.settings.removalDelay, (left) =>
                        show(`Skipped one · next in ${left}`),
                    );
                }
                removeNextPackage(licensesToRemove, i + 1, ui);
            } else if (data.success === 1) {
                state.removedDetails.push(license.details);
                if (i + 1 < licensesToRemove.length) {
                    const eta = calculateETA(licensesToRemove.length - i, state.settings.removalDelay);
                    await countdown(state.settings.removalDelay, (left) =>
                        show(`Next removal in ${left} · ETA ${eta}`),
                    );
                }
                removeNextPackage(licensesToRemove, i + 1, ui); // Next package
            } else {
                throw new Error(data.error || 'Unknown response from Steam API.');
            }
        } catch (error) {
            console.error(`Network or parsing error for ${license.packageId}: ${error}`);
            await countdown(30000, (left) =>
                show(`Removal failed · retrying or skipping in ${left}`, 'error'),
            );
            if (failures < 2 || !state.isCleaning) {
                removeNextPackage(licensesToRemove, i, ui, failures + 1); // Retry same package
            } else {
                state.skippedDetails.push(`${license.details} - failed 3 times (${error.message})`);
                removeNextPackage(licensesToRemove, i + 1, ui);
            }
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


        const mainContainer = document.getElementById('cleanup-controls');
        document.getElementById('scan-button').disabled = true;
        document.getElementById('dry-run-button').disabled = true;

        const ui = createProgressPanel();
        mainContainer.appendChild(ui.panel);
        const cancelButton = createCancelButton();
        mainContainer.appendChild(cancelButton);

        state.isCleaning = true;
        state.removedDetails = []; // Reset for this run
        state.skippedDetails = [];

        state.pageTitle = document.title;
        window.addEventListener('beforeunload', warnBeforeUnload);

        removeNextPackage(licensesToRemove, 0, ui);
    };

    const startDryRun = async () => {
        await scanAllPages(false);

        if (state.scannedLicenses.length > 0) {
            showDryRunModal();
        }
    };

    const scanAllPages = async (showReview = true) => {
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
        let scanError = '';

        while (hasMorePages && !scanCancelled) {
            statusElement.textContent = `Scanning Page ${page}... (${allLicenses.length} match(es) found)`;
            visitedUrls.add(currentUrl.href);
            try {
                // English pages: parseSteamDate can't read localized dates.
                const pageUrl = new URL(currentUrl.href);
                pageUrl.searchParams.set('l', 'english');
                const response = await fetch(pageUrl.href);
                if (!response.ok) {
                    scanError = `HTTP ${response.status}`;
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
                foundLicenses.forEach((license) => {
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
                scanError = error.message;
                hasMorePages = false;
            }
        }

        if (state.settings.lookupApps) {
            await addAppInfo(
                allLicenses,
                () => scanCancelled,
                (text) => {
                    if (!scanCancelled) statusElement.textContent = text;
                },
            );
        }
        const wantedType = state.settings.licenseTypeFilter;
        const matches = allLicenses.filter((license) => wantedType === 'all' || license.type === wantedType);

        const scanStats = {
            pagesScanned,
            totalDataRows,
            totalRemovableRows,
            startDate,
            endDate,
        };
        console.log('[Steam License Cleanup] Scan finished:', scanStats, 'Matches:', matches.length);

        document.body.removeChild(modal); // Close scanning modal
        if (scanCancelled) {
            state.scannedLicenses = [];
            return;
        }
        state.scannedLicenses = matches;
        if (scanError) {
            alert(`Scan incomplete: page ${page} failed (${scanError}). Results only cover the pages before it.`);
        }
        if (showReview !== false || matches.length === 0) {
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
            'Stop Cleanup',
            'Stop now. Licenses already removed stay removed.',
            () => {
                state.isCleaning = false;
                state.cancelWait?.();
            },
        );
        button.classList.add('cancel-button');
        return button;
    };

    const createProgressPanel = () => {
        const panel = document.createElement('div');
        panel.className = 'progress-bar-container';
        panel.innerHTML = `
            <div class="progress-track"><div class="progress-bar"></div><span class="progress-label"></span></div>
            <div class="progress-headline"></div>
            <div class="progress-detail progress-counts"></div>
            <div class="progress-detail progress-license"></div>
            <div class="progress-detail progress-hint">Steam is limiting requests. Leave this tab open; it retries automatically.</div>
        `;
        const find = (name) => panel.querySelector(`.progress-${name}`);
        return {
            panel,
            bar: find('bar'),
            label: find('label'),
            headline: find('headline'),
            counts: find('counts'),
            license: find('license'),
            hint: find('hint'),
        };
    };

    const updateProgress = (ui, total, licenseName, headline, tone) => {
        const removed = state.removedDetails.length;
        const skipped = state.skippedDetails.length;
        const done = removed + skipped;
        const percent = Math.round((done / total) * 100);
        const color = tone ? `var(--steam-${tone})` : 'var(--steam-blue)';

        ui.bar.style.width = `${percent}%`;
        ui.bar.style.backgroundColor = color;
        ui.label.textContent = `${done} / ${total} · ${percent}%`;
        ui.headline.textContent = headline;
        ui.headline.style.color = color;
        ui.counts.textContent = `Removed ${removed} · Skipped ${skipped} · Left ${total - done}`;
        ui.license.textContent = licenseName;
        ui.license.title = licenseName;
        ui.hint.hidden = tone !== 'warning';
    };

    const showModal = (title, content, buttons, isClosable = true, closeText = 'Close') => {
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
            const closeButton = createButton('modal-close', closeText, 'Close this dialog', () =>
                document.body.removeChild(modalOverlay),
            );
            footer.appendChild(closeButton);
        }

        modalContent.appendChild(footer);
        modalOverlay.appendChild(modalContent);
        document.body.appendChild(modalOverlay);
        // Keeps Enter/Space off the page behind; prefer the harmless Close/Cancel button.
        (footer.querySelector('#modal-close') || footer.querySelector('button'))?.focus();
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
            <label class="settings-label" for="keywords-textarea">Inclusion keywords</label>
            <p class="settings-hint">Licenses containing these are selected for removal. Separate with commas or new lines.</p>
            <textarea id="keywords-textarea" class="modal-input modal-textarea">${escapeHtml(state.settings.keywords.join(', '))}</textarea>
            <label class="settings-label" for="exclusions-textarea">Exclusion keywords</label>
            <p class="settings-hint">Licenses containing these are protected, even if they match an inclusion keyword.</p>
            <textarea id="exclusions-textarea" class="modal-input modal-textarea">${escapeHtml(state.settings.exclusions.join(', '))}</textarea>
            <p style="color: var(--steam-warning); margin: 0 0 15px;"><strong>Warning:</strong> If both keyword fields are empty, ALL removable licenses in the chosen date range are selected for review.</p>
            <label class="settings-label"><input type="checkbox" id="lookup-input" ${state.settings.lookupApps ? 'checked' : ''}> Look up App ID and type on Steam</label>
            <p class="settings-hint" style="margin-bottom: 15px;">More accurate, but scans are much slower on large lists: Steam limits lookups. Types marked "?" are guessed from the name.</p>
            <label class="settings-label" for="delay-input">Delay between removals (seconds)</label>
            <p class="settings-hint">Short delays hit Steam's rate limit sooner. Default is 600.</p>
            <input type="number" id="delay-input" class="modal-input" min="1" value="${state.settings.removalDelay / 1000}">
            <span id="delay-readout" class="settings-hint"></span>
        `;
        const parseInput = (text) =>
            text
                .split(/[,\n]/)
                .map((k) => k.trim())
                .filter(Boolean);

        const buttons = [
            {
                text: 'Reset to Default',
                class: 'footer-left',
                closes: false,
                onClick: () => {
                    document.getElementById('keywords-textarea').value = DEFAULTS.keywords.join(', ');
                    document.getElementById('exclusions-textarea').value = DEFAULTS.exclusions.join(', ');
                    document.getElementById('delay-input').value = DEFAULTS.removalDelay / 1000;
                    document.getElementById('lookup-input').checked = DEFAULTS.lookupApps;
                    updateReadout();
                },
            },
            {
                text: 'Save',
                class: 'primary-button',
                closes: true,
                onClick: () => {
                    state.settings.keywords = parseInput(document.getElementById('keywords-textarea').value);
                    state.settings.exclusions = parseInput(document.getElementById('exclusions-textarea').value);
                    state.settings.removalDelay = parseDelay(document.getElementById('delay-input').value);
                    state.settings.lookupApps = document.getElementById('lookup-input').checked;
                    saveSettings();
                    updateSettingsSummary();
                },
            },
        ];
        const parseDelay = (value) => Math.max(0, parseInt(value, 10)) * 1000 || DEFAULTS.removalDelay;

        const modal = showModal(
            `Cleanup Settings <small class="settings-hint">v${scriptVersion}</small>`,
            content,
            buttons,
        );

        const delayInput = modal.querySelector('#delay-input');
        // Shows what Save will actually store, including the fallback for blank or 0.
        const updateReadout = () => {
            modal.querySelector('#delay-readout').textContent = `= ${formatDuration(parseDelay(delayInput.value))}`;
        };
        delayInput.addEventListener('input', updateReadout);
        updateReadout();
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
                <div style="background-color: rgba(102, 192, 244, 0.08); border: 1px solid var(--steam-border-color); border-radius: 4px; padding: 14px 16px; margin: 14px 0;">
                    <div style="display: flex; gap: 20px; flex-wrap: wrap; margin-bottom: 10px;">
                        <div><span style="opacity: 0.75;">Pages scanned:</span> <strong>${scanStats.pagesScanned}</strong></div>
                        <div><span style="opacity: 0.75;">License rows:</span> <strong>${scanStats.totalDataRows}</strong></div>
                        <div><span style="opacity: 0.75;">Removable free licenses:</span> <strong>${scanStats.totalRemovableRows}</strong></div>
                    </div>
                    <div style="border-top: 1px solid var(--steam-border-color); padding-top: 10px; font-size: 13px; line-height: 1.6;">
                        <div><strong>Date Range:</strong> ${dateLabel}</div>
                        <div><strong>License Type:</strong> ${typeLabel}</div>
                        <div><strong>Inclusion Keywords:</strong> ${escapeHtml(keywordsLabel)}</div>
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
                    `<li><label><input type="checkbox" class="license-checkbox" data-index="${index}" checked> ${typeTag(lic)}${escapeHtml(lic.details)}</label></li>`,
            )
            .join('');

        const content = `
            <p>Found <strong>${state.scannedLicenses.length}</strong> license(s) matching your criteria. Review the list below and uncheck any you wish to keep.</p>
            <div class="review-controls">
                <button class="steam-cleanup-button" id="select-all">Select All</button>
                <button class="steam-cleanup-button" id="deselect-all">Deselect All</button>
            </div>
            <input type="search" id="review-search" class="modal-input" placeholder="Search this list..." aria-label="Search licenses">
            <ul id="review-list">${listItems}</ul>
        `;
        const buttons = [
            {
                text: `Remove Selected (0)`,
                id: 'review-proceed-button',
                class: 'cancel-button',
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
        modal.querySelector('#review-search').addEventListener('input', (event) => {
            const query = event.target.value.trim().toLowerCase();
            checkboxes.forEach((cb) => {
                const item = cb.closest('li');
                item.style.display = item.textContent.toLowerCase().includes(query) ? '' : 'none';
            });
        });
        // Select/Deselect All only touch rows the search leaves visible.
        const visible = () => [...checkboxes].filter((cb) => cb.closest('li').style.display !== 'none');
        modal.querySelector('#select-all').addEventListener('click', () => {
            visible().forEach((cb) => (cb.checked = true));
            updateCount();
        });
        modal.querySelector('#deselect-all').addEventListener('click', () => {
            visible().forEach((cb) => (cb.checked = false));
            updateCount();
        });
        updateCount();
    };

    const showConfirmModal = (selectedLicenses) => {
        const count = selectedLicenses.length;
        const large =
            count > state.settings.largeOperationThreshold
                ? `<p style="color: var(--steam-warning);"><strong>Large operation:</strong> at least ${calculateETA(count, state.settings.removalDelay)} with ${state.settings.removalDelay / 1000}s delays, longer if rate-limited.</p>`
                : '';
        showModal(
            'Confirm Cleanup',
            `<p>You are about to permanently remove <strong>${count}</strong> license(s). This action cannot be undone.</p>${large}`,
            [{ text: `Remove ${count} license(s)`, class: 'cancel-button', closes: true, onClick: () => startCleanup(selectedLicenses) }],
            true,
            'Cancel',
        );
    };

    const showDryRunModal = () => {
        const typeBreakdown = {};
        state.scannedLicenses.forEach((license) => {
            typeBreakdown[license.type] = (typeBreakdown[license.type] || 0) + 1;
        });

        const typeSummary = Object.entries(typeBreakdown)
            .map(([type, count]) => `<li><strong>${count}</strong> ${type}${count !== 1 ? 's' : ''}</li>`)
            .join('');

        const content = `
            <div style="background-color: rgba(102, 192, 244, 0.1); border: 1px solid var(--steam-blue); border-radius: 4px; padding: 15px; margin-bottom: 15px;">
                <p style="color: var(--steam-blue); font-weight: bold; margin: 0;">Dry Run Preview</p>
            </div>
            <p><strong>Would remove ${state.scannedLicenses.length} license(s):</strong></p>
            <ul style="margin-bottom: 15px;">${typeSummary}</ul>
            <ul id="review-list" class="static-list">${state.scannedLicenses.map((lic) => `<li><label>${typeTag(lic)}${escapeHtml(lic.details)}</label></li>`).join('')}</ul>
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
        let content = `<p>Cleanup finished. Removed <strong>${state.removedDetails.length}</strong> license(s).</p>`;

        if (state.skippedDetails.length > 0) {
            content += `<p style="color: var(--steam-warning);">Skipped <strong>${state.skippedDetails.length}</strong> license(s):</p><ul>${listHtml(state.skippedDetails)}</ul>`;
        }

        if (state.removedDetails.length > 0) {
            content += `<details><summary style="cursor: pointer;">Show removed licenses</summary><ul>${listHtml(state.removedDetails)}</ul></details>`;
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

    // Shows what a scan will use without opening Settings.
    const updateSettingsSummary = () => {
        const { keywords, exclusions, removalDelay, lookupApps } = state.settings;
        const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
        const tags = [
            keywords.length ? plural(keywords.length, 'keyword') : 'No keywords: ALL removable licenses match',
            plural(exclusions.length, 'exclusion'),
            `${formatDuration(removalDelay)} delay`,
            lookupApps ? 'App lookup on (slower scans)' : 'App lookup off',
        ].map((text) => {
            const tag = document.createElement('span');
            tag.className = 'summary-tag';
            tag.textContent = text;
            return tag;
        });
        document.getElementById('settings-summary').replaceChildren(...tags);
    };

    // --- INITIALIZATION ---
    const init = () => {
        addGlobalStyle();
        document.addEventListener('keydown', (event) => {
            const modal = [...document.querySelectorAll('.modal-overlay')].pop();
            if (!modal) return;
            if (event.key === 'Escape') modal.querySelector('#modal-close')?.click();
            if (event.key !== 'Tab') return;
            // Keep Tab inside the top dialog instead of reaching the page behind it.
            const items = [...modal.querySelectorAll('button, input, textarea, summary')].filter(
                (el) => !el.disabled && el.getClientRects().length,
            );
            if (!items.length) return event.preventDefault();
            const edge = event.shiftKey ? items[0] : items[items.length - 1];
            if (document.activeElement === edge || !modal.contains(document.activeElement)) {
                event.preventDefault();
                (event.shiftKey ? items[items.length - 1] : items[0]).focus();
            }
        });
        loadSettings();
        const pageContent = document.querySelector('.page_content_ctn');
        if (!pageContent) {
            console.error('Page content container not found.');
            return;
        }

        const controlsContainer = document.createElement('div');
        controlsContainer.className = 'cleanup-controls-container';
        controlsContainer.id = 'cleanup-controls';

        const filterRow = document.createElement('div');
        filterRow.className = 'controls-row';
        filterRow.innerHTML = `
            <label for="start-date-input">From:</label>
            <input type="date" id="start-date-input">
            <label for="end-date-input">To:</label>
            <input type="date" id="end-date-input">
            <button type="button" class="link-button" id="clear-dates" title="Scan all dates">Clear dates</button>
            <label for="license-type-filter">License type:</label>
            <select id="license-type-filter">
                <option value="all">All Types</option>
                <option value="game">Games</option>
                <option value="dlc">DLC</option>
                <option value="soundtrack">Soundtracks</option>
                <option value="demo">Demos</option>
            </select>
        `;
        const dateInputs = filterRow.querySelectorAll('input');
        const clearButton = filterRow.querySelector('#clear-dates');
        const dateKey = (input) => `steamLicenseCleanup:${input.id}`;
        const updateClearButton = () => {
            clearButton.disabled = ![...dateInputs].some((input) => input.value);
        };
        dateInputs.forEach((input) => {
            input.value = localStorage.getItem(dateKey(input)) || '';
            input.addEventListener('change', () => {
                localStorage.setItem(dateKey(input), input.value);
                updateClearButton();
            });
        });
        clearButton.addEventListener('click', () => {
            dateInputs.forEach((input) => {
                input.value = '';
                localStorage.removeItem(dateKey(input));
            });
            updateClearButton();
        });
        updateClearButton();

        const typeSelect = filterRow.querySelector('#license-type-filter');
        typeSelect.value = state.settings.licenseTypeFilter;
        typeSelect.addEventListener('change', () => {
            state.settings.licenseTypeFilter = typeSelect.value;
            saveSettings();
        });

        const summary = document.createElement('div');
        summary.id = 'settings-summary';
        const header = document.createElement('div');
        header.className = 'cleanup-header';
        header.innerHTML = '<span class="cleanup-title">Steam License Cleanup</span>';
        controlsContainer.append(header, filterRow, summary);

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

        scanButton.classList.add('primary-button');
        header.append(settingsButton);
        controlsContainer.append(scanButton, dryRunButton);
        pageContent.parentNode.insertBefore(controlsContainer, pageContent);
        updateSettingsSummary();
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
