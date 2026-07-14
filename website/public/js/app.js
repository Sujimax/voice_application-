document.addEventListener('DOMContentLoaded', async () => {
    initScrollAnimations();

    const appsGrid = document.getElementById('appsGrid');
    if (!appsGrid) return;

    const selectAllCheckbox = document.getElementById('selectAll');
    const enableBtn = document.getElementById('enableBtn');
    const selectedCount = document.getElementById('selectedCount');
    const saveStatus = document.getElementById('saveStatus');
    const statusCard = document.getElementById('statusCard');
    const statusText = document.getElementById('statusText');
    const userNameEl = document.getElementById('userName');
    const greetingNameEl = document.getElementById('greetingName');
    const userAvatarEl = document.getElementById('userAvatar');

    let user = null;
    let currentApps = [];

    try {
        const res = await fetch('/user');
        if (res.ok) {
            user = await res.json();
            if (userNameEl) userNameEl.textContent = user.name || user.email;
            if (greetingNameEl) greetingNameEl.textContent = user.name ? user.name.split(' ')[0] : 'User';
            if (userAvatarEl) userAvatarEl.textContent = (user.name || user.email || 'U')[0].toUpperCase();
        }
    } catch (e) {
        console.error('Failed to fetch user:', e);
    }

    try {
        const res = await fetch('/api/selections');
        if (res.ok) {
            const data = await res.json();
            currentApps = data.apps || [];
        }
    } catch (e) {
        console.error('Failed to load selections:', e);
    }

    const checkboxes = appsGrid.querySelectorAll('.app-checkbox');

    checkboxes.forEach(cb => {
        if (currentApps.includes(cb.value)) {
            cb.checked = true;
        }
        cb.addEventListener('change', updateUI);
    });

    updateUI();

    function updateUI() {
        const checked = appsGrid.querySelectorAll('.app-checkbox:checked');
        const count = checked.length;
        const total = checkboxes.length;

        if (selectedCount) {
            selectedCount.textContent = `${count} of ${total} selected`;
        }

        if (enableBtn) {
            enableBtn.disabled = count === 0;
        }

        if (selectAllCheckbox) {
            selectAllCheckbox.checked = count === total && total > 0;
        }

        if (statusCard && statusText) {
            if (count > 0) {
                statusCard.classList.add('active');
                statusText.textContent = `${count} app${count > 1 ? 's' : ''} enabled`;
            } else {
                statusCard.classList.remove('active');
                statusText.textContent = 'No apps selected';
            }
        }
    }

    if (selectAllCheckbox) {
        selectAllCheckbox.addEventListener('change', () => {
            checkboxes.forEach(cb => {
                cb.checked = selectAllCheckbox.checked;
            });
            updateUI();
        });
    }

    if (enableBtn) {
        enableBtn.addEventListener('click', async () => {
            const checked = appsGrid.querySelectorAll('.app-checkbox:checked');
            const selectedApps = Array.from(checked).map(cb => cb.value);

            enableBtn.disabled = true;
            enableBtn.innerHTML = `
                <svg class="spin" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                Saving...
            `;
            if (saveStatus) {
                saveStatus.textContent = '';
                saveStatus.className = 'save-status';
            }

            try {
                const res = await fetch('/api/selections', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ apps: selectedApps })
                });

                const data = await res.json();

                if (res.ok && data.success) {
                    if (saveStatus) {
                        saveStatus.innerHTML = 'Settings saved! Voice Assistant will now appear in the selected applications.';
                        saveStatus.className = 'save-status success';
                    }
                } else {
                    if (saveStatus) {
                        saveStatus.textContent = data.error || 'Failed to save settings. Please try again.';
                        saveStatus.className = 'save-status error';
                    }
                }
            } catch (e) {
                if (saveStatus) {
                    saveStatus.textContent = 'Network error. Please check your connection and try again.';
                    saveStatus.className = 'save-status error';
                }
            }

            enableBtn.disabled = false;
            enableBtn.innerHTML = `
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>
                Enable Voice Assistant
            `;

            setTimeout(() => {
                if (saveStatus) {
                    saveStatus.textContent = '';
                    saveStatus.className = 'save-status';
                }
            }, 5000);
        });
    }
});

function initScrollAnimations() {
    const elements = document.querySelectorAll('.animate-on-scroll');
    if (!elements.length) return;

    const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            if (entry.isIntersecting) {
                entry.target.classList.add('visible');
                observer.unobserve(entry.target);
            }
        });
    }, {
        threshold: 0.05,
        rootMargin: '50px 0px 0px 0px'
    });

    elements.forEach(el => observer.observe(el));

    setTimeout(() => {
        elements.forEach(el => {
            if (!el.classList.contains('visible')) {
                const rect = el.getBoundingClientRect();
                if (rect.top < window.innerHeight + 50) {
                    el.classList.add('visible');
                }
            }
        });
    }, 300);
}

function logout() {
    window.location.href = '/auth/logout';
}
