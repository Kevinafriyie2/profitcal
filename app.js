/**
 * =====================================================
 * Inventory Costing, Pricing & Product Manager
 * A complete client-side inventory management application
 * =====================================================
 * 
 * Architecture: Modular IIFE pattern
 * Storage: Browser LocalStorage
 * Features: CRUD, Custom Fields, Image Upload, Export
 * =====================================================
 */

(function () {
    'use strict';

    // =====================================================
    // CONSTANTS & STATE
    // =====================================================
    const STORAGE_KEYS = {
        PRODUCTS: 'inv_products',
        CUSTOM_FIELDS: 'inv_custom_fields',
        SETTINGS: 'inv_settings',
        THEME: 'inv_theme'
    };

    const DEFAULT_SETTINGS = {
        companyName: 'My Inventory',
        currencySymbol: 'GH\u20B5',
        itemsPerPage: 10
    };

    // Application state
    const state = {
        products: [],
        customFields: [],
        settings: { ...DEFAULT_SETTINGS },
        currentImages: [],
        editingProductId: null,
        currentPage: 1,
        deleteProductId: null,
        filters: {
            search: '',
            dateFrom: '',
            dateTo: '',
            sort: '',
            customFields: {}
        }
    };

    // =====================================================
    // LOCAL STORAGE HELPERS
    // =====================================================
    const Storage = {
        get(key, fallback = null) {
            try {
                const data = localStorage.getItem(key);
                return data ? JSON.parse(data) : fallback;
            } catch (e) {
                console.error('Storage get error:', e);
                return fallback;
            }
        },
        set(key, value) {
            try {
                localStorage.setItem(key, JSON.stringify(value));
            } catch (e) {
                console.error('Storage set error:', e);
                UI.showToast('Storage limit reached. Try removing some images.', 'danger');
            }
        },
        remove(key) {
            localStorage.removeItem(key);
        }
    };

    // =====================================================
    // UTILITY FUNCTIONS
    // =====================================================
    const Utils = {
        // Generate unique ID
        generateId() {
            return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
        },

        // Format currency
        formatCurrency(amount) {
            const symbol = state.settings.currencySymbol || 'GH\u20B5';
            return `${symbol} ${parseFloat(amount || 0).toFixed(2)}`;
        },

        // Format date
        formatDate(dateStr) {
            if (!dateStr) return '-';
            const date = new Date(dateStr);
            return date.toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric'
            });
        },

        // Format date-time for export
        formatDateTime(date) {
            return date.toLocaleString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        },

        // Escape HTML to prevent XSS
        escapeHtml(text) {
            const div = document.createElement('div');
            div.textContent = text;
            return div.innerHTML;
        },

        // Compress image to base64
        compressImage(file, maxWidth = 400, quality = 0.7) {
            return new Promise((resolve) => {
                const reader = new FileReader();
                reader.onload = (e) => {
                    const img = new Image();
                    img.onload = () => {
                        const canvas = document.createElement('canvas');
                        const ratio = Math.min(maxWidth / img.width, maxWidth / img.height);
                        canvas.width = img.width * ratio;
                        canvas.height = img.height * ratio;
                        const ctx = canvas.getContext('2d');
                        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                        resolve(canvas.toDataURL('image/jpeg', quality));
                    };
                    img.src = e.target.result;
                };
                reader.readAsDataURL(file);
            });
        }
    };

    // =====================================================
    // UI HELPERS
    // =====================================================
    const UI = {
        // Show toast notification
        showToast(message, type = 'success') {
            const container = document.getElementById('toastContainer');
            const icons = {
                success: 'bi-check-circle-fill',
                danger: 'bi-exclamation-circle-fill',
                warning: 'bi-exclamation-triangle-fill',
                info: 'bi-info-circle-fill'
            };

            const toastEl = document.createElement('div');
            toastEl.className = `toast align-items-center text-bg-${type} border-0 show`;
            toastEl.setAttribute('role', 'alert');
            toastEl.innerHTML = `
                <div class="d-flex">
                    <div class="toast-body">
                        <i class="bi ${icons[type] || icons.info} me-2"></i>${Utils.escapeHtml(message)}
                    </div>
                    <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
                </div>
            `;
            container.appendChild(toastEl);

            setTimeout(() => {
                toastEl.remove();
            }, 4000);
        },

        // Show confirm dialog
        showConfirm(title, message) {
            return new Promise((resolve) => {
                // Use the built-in modal
                document.getElementById('deleteItemName').textContent = title;
                const modal = new bootstrap.Modal(document.getElementById('confirmDeleteModal'));
                const confirmBtn = document.getElementById('confirmDeleteBtn');

                const handler = () => {
                    modal.hide();
                    confirmBtn.removeEventListener('click', handler);
                    resolve(true);
                };

                confirmBtn.addEventListener('click', handler);

                document.getElementById('confirmDeleteModal').addEventListener('hidden.bs.modal', function onHidden() {
                    confirmBtn.removeEventListener('click', handler);
                    this.removeEventListener('hidden.bs.modal', onHidden);
                    if (!confirmBtn.onclick) resolve(false);
                }, { once: true });

                modal.show();
            });
        },

        // Show loading overlay
        showLoading() {
            const overlay = document.createElement('div');
            overlay.className = 'spinner-overlay';
            overlay.id = 'loadingOverlay';
            overlay.innerHTML = '<div class="spinner-border text-light" role="status"></div>';
            document.body.appendChild(overlay);
        },

        hideLoading() {
            const overlay = document.getElementById('loadingOverlay');
            if (overlay) overlay.remove();
        },

        // Update page title
        updateTitle(title) {
            document.getElementById('pageTitle').textContent = title;
        }
    };

    // =====================================================
    // CUSTOM FIELDS MANAGEMENT
    // =====================================================
    const CustomFields = {
        // Load custom fields from storage
        load() {
            state.customFields = Storage.get(STORAGE_KEYS.CUSTOM_FIELDS, []);
        },

        // Save custom fields to storage
        save() {
            Storage.set(STORAGE_KEYS.CUSTOM_FIELDS, state.customFields);
        },

        // Add new custom field
        add(name, type, options = '', required = false) {
            const field = {
                id: Utils.generateId(),
                name: name.trim(),
                type,
                options: options ? options.split(',').map(o => o.trim()).filter(o => o) : [],
                required
            };
            state.customFields.push(field);
            this.save();
            this.renderList();
            this.renderFormFields();
            this.renderTableHeaders();
            this.renderFilterFields();
            UI.showToast(`Field "${field.name}" added`);
        },

        // Delete custom field
        delete(id) {
            const field = state.customFields.find(f => f.id === id);
            if (field) {
                state.customFields = state.customFields.filter(f => f.id !== id);
                // Remove field data from all products
                state.products.forEach(product => {
                    if (product.customFields) {
                        delete product.customFields[id];
                    }
                });
                Storage.set(STORAGE_KEYS.PRODUCTS, state.products);
                this.save();
                this.renderList();
                this.renderFormFields();
                this.renderTableHeaders();
                this.renderFilterFields();
                Products.renderTable();
                Dashboard.updateStats();
                UI.showToast(`Field "${field.name}" deleted`, 'info');
            }
        },

        // Rename custom field
        rename(id, newName) {
            const field = state.customFields.find(f => f.id === id);
            if (field) {
                field.name = newName.trim();
                this.save();
                this.renderList();
                this.renderTableHeaders();
                UI.showToast('Field renamed');
            }
        },

        // Move field up
        moveUp(id) {
            const idx = state.customFields.findIndex(f => f.id === id);
            if (idx > 0) {
                [state.customFields[idx], state.customFields[idx - 1]] = [state.customFields[idx - 1], state.customFields[idx]];
                this.save();
                this.renderList();
            }
        },

        // Move field down
        moveDown(id) {
            const idx = state.customFields.findIndex(f => f.id === id);
            if (idx < state.customFields.length - 1) {
                [state.customFields[idx], state.customFields[idx + 1]] = [state.customFields[idx + 1], state.customFields[idx]];
                this.save();
                this.renderList();
            }
        },

        // Render custom fields management list
        renderList() {
            const container = document.getElementById('customFieldsList');
            const emptyState = document.getElementById('cfEmptyState');

            if (state.customFields.length === 0) {
                container.innerHTML = '';
                emptyState.classList.remove('d-none');
                return;
            }

            emptyState.classList.add('d-none');
            container.innerHTML = state.customFields.map((field, index) => `
                <div class="cf-item" draggable="true" data-id="${field.id}">
                    <div class="d-flex align-items-center">
                        <span class="drag-handle"><i class="bi bi-grip-vertical"></i></span>
                        <span class="cf-name me-2">${Utils.escapeHtml(field.name)}</span>
                        ${field.required ? '<span class="badge bg-danger badge-required">Required</span>' : ''}
                    </div>
                    <div class="d-flex align-items-center gap-2">
                        <span class="cf-type">${field.type}</span>
                        <div class="cf-actions">
                            <button class="btn btn-sm btn-outline-secondary" onclick="App.moveFieldUp('${field.id}')" title="Move Up" ${index === 0 ? 'disabled' : ''}>
                                <i class="bi bi-arrow-up"></i>
                            </button>
                            <button class="btn btn-sm btn-outline-secondary" onclick="App.moveFieldDown('${field.id}')" title="Move Down" ${index === state.customFields.length - 1 ? 'disabled' : ''}>
                                <i class="bi bi-arrow-down"></i>
                            </button>
                            <button class="btn btn-sm btn-outline-primary" onclick="App.editField('${field.id}')" title="Rename">
                                <i class="bi bi-pencil"></i>
                            </button>
                            <button class="btn btn-sm btn-outline-danger" onclick="App.deleteField('${field.id}')" title="Delete">
                                <i class="bi bi-trash"></i>
                            </button>
                        </div>
                    </div>
                </div>
            `).join('');
        },

        // Render custom fields in product form
        renderFormFields() {
            const container = document.getElementById('formCustomFields');

            if (state.customFields.length === 0) {
                container.innerHTML = '';
                return;
            }

            let html = '<hr><h6 class="mb-3"><i class="bi bi-sliders me-2"></i>Custom Fields</h6><div class="row g-3">';

            state.customFields.forEach(field => {
                const editingProduct = state.editingProductId
                    ? state.products.find(p => p.id === state.editingProductId)
                    : null;
                const value = editingProduct && editingProduct.customFields
                    ? (editingProduct.customFields[field.id] || '')
                    : '';

                html += `<div class="col-md-6">`;
                html += `<label class="form-label">${Utils.escapeHtml(field.name)} ${field.required ? '<span class="text-danger">*</span>' : ''}</label>`;

                switch (field.type) {
                    case 'textarea':
                        html += `<textarea class="form-control custom-field-input" data-field-id="${field.id}" rows="2" ${field.required ? 'required' : ''}>${Utils.escapeHtml(value)}</textarea>`;
                        break;
                    case 'dropdown':
                        html += `<select class="form-select custom-field-input" data-field-id="${field.id}" ${field.required ? 'required' : ''}>`;
                        html += `<option value="">Select...</option>`;
                        field.options.forEach(opt => {
                            html += `<option value="${Utils.escapeHtml(opt)}" ${value === opt ? 'selected' : ''}>${Utils.escapeHtml(opt)}</option>`;
                        });
                        html += `</select>`;
                        break;
                    case 'number':
                        html += `<input type="number" class="form-control custom-field-input" data-field-id="${field.id}" value="${Utils.escapeHtml(value)}" step="0.01" ${field.required ? 'required' : ''}>`;
                        break;
                    case 'date':
                        html += `<input type="date" class="form-control custom-field-input" data-field-id="${field.id}" value="${Utils.escapeHtml(value)}" ${field.required ? 'required' : ''}>`;
                        break;
                    default:
                        html += `<input type="text" class="form-control custom-field-input" data-field-id="${field.id}" value="${Utils.escapeHtml(value)}" ${field.required ? 'required' : ''}>`;
                }
                html += `</div>`;
            });

            html += '</div>';
            container.innerHTML = html;
        },

        // Render custom field columns in table header
        renderTableHeaders() {
            const headRow = document.getElementById('productsTableHead');
            // Build base headers
            let html = `
                <th>Image</th>
                <th>Item Name</th>
                <th>Purchase Price</th>
                <th>Shipping Fee</th>
                <th>Total Cost</th>
                <th>Profit</th>
                <th>Selling Price</th>
            `;

            // Add custom field headers
            state.customFields.forEach(field => {
                html += `<th>${Utils.escapeHtml(field.name)}</th>`;
            });

            html += `
                <th>Notes</th>
                <th>Date Added</th>
                <th>Actions</th>
            `;

            headRow.innerHTML = html;
        },

        // Render custom field filter inputs
        renderFilterFields() {
            const container = document.getElementById('customFieldFilters');

            if (state.customFields.length === 0) {
                container.classList.add('d-none');
                return;
            }

            container.classList.remove('d-none');
            let html = '';

            state.customFields.forEach(field => {
                html += `<div class="col-md-3">`;
                html += `<input type="text" class="form-control form-control-sm" id="cfFilter_${field.id}" placeholder="Filter by ${Utils.escapeHtml(field.name)}" data-cf-filter="${field.id}">`;
                html += `</div>`;
            });

            container.innerHTML = html;
        },

        // Initialize drag and drop for reordering
        initDragDrop() {
            const container = document.getElementById('customFieldsList');
            let draggedItem = null;

            container.addEventListener('dragstart', (e) => {
                draggedItem = e.target.closest('.cf-item');
                if (draggedItem) {
                    draggedItem.classList.add('dragging');
                    e.dataTransfer.effectAllowed = 'move';
                }
            });

            container.addEventListener('dragend', (e) => {
                if (draggedItem) {
                    draggedItem.classList.remove('dragging');
                    draggedItem = null;
                }
            });

            container.addEventListener('dragover', (e) => {
                e.preventDefault();
                const target = e.target.closest('.cf-item');
                if (target && target !== draggedItem) {
                    const rect = target.getBoundingClientRect();
                    const midY = rect.top + rect.height / 2;
                    if (e.clientY < midY) {
                        container.insertBefore(draggedItem, target);
                    } else {
                        container.insertBefore(draggedItem, target.nextSibling);
                    }

                    // Update order in state
                    const items = container.querySelectorAll('.cf-item');
                    const newOrder = [];
                    items.forEach(item => {
                        const id = item.dataset.id;
                        const field = state.customFields.find(f => f.id === id);
                        if (field) newOrder.push(field);
                    });
                    state.customFields = newOrder;
                    this.save();
                }
            });
        }
    };

    // =====================================================
    // PRODUCT MANAGEMENT
    // =====================================================
    const Products = {
        // Load products from storage
        load() {
            state.products = Storage.get(STORAGE_KEYS.PRODUCTS, []);
        },

        // Save products to storage
        save() {
            Storage.set(STORAGE_KEYS.PRODUCTS, state.products);
        },

        // Get filtered and sorted products
        getFiltered() {
            let filtered = [...state.products];

            // Search filter
            if (state.filters.search) {
                const query = state.filters.search.toLowerCase();
                filtered = filtered.filter(p => p.name.toLowerCase().includes(query));
            }

            // Date range filter
            if (state.filters.dateFrom) {
                const from = new Date(state.filters.dateFrom);
                filtered = filtered.filter(p => new Date(p.createdAt) >= from);
            }
            if (state.filters.dateTo) {
                const to = new Date(state.filters.dateTo);
                to.setHours(23, 59, 59);
                filtered = filtered.filter(p => new Date(p.createdAt) <= to);
            }

            // Custom field filters
            Object.keys(state.filters.customFields).forEach(fieldId => {
                const value = state.filters.customFields[fieldId];
                if (value) {
                    filtered = filtered.filter(p => {
                        const cf = p.customFields && p.customFields[fieldId];
                        return cf && String(cf).toLowerCase().includes(value.toLowerCase());
                    });
                }
            });

            // Sorting
            if (state.filters.sort) {
                const [field, direction] = state.filters.sort.split('-');
                filtered.sort((a, b) => {
                    let valA, valB;
                    switch (field) {
                        case 'name':
                            valA = a.name.toLowerCase();
                            valB = b.name.toLowerCase();
                            break;
                        case 'cost':
                            valA = a.totalCost || 0;
                            valB = b.totalCost || 0;
                            break;
                        case 'price':
                            valA = a.sellingPrice || 0;
                            valB = b.sellingPrice || 0;
                            break;
                        case 'date':
                            valA = new Date(a.createdAt).getTime();
                            valB = new Date(b.createdAt).getTime();
                            break;
                        default:
                            return 0;
                    }
                    if (direction === 'asc') return valA > valB ? 1 : -1;
                    return valA < valB ? 1 : -1;
                });
            }

            return filtered;
        },

        // Render products table
        renderTable() {
            const filtered = this.getFiltered();
            const tbody = document.getElementById('productsTableBody');
            const emptyState = document.getElementById('emptyState');
            const table = document.getElementById('productsTable');

            if (filtered.length === 0) {
                tbody.innerHTML = '';
                table.classList.add('d-none');
                emptyState.classList.remove('d-none');
                document.getElementById('productCount').textContent = '0 products';
                document.getElementById('pagination').innerHTML = '';
                return;
            }

            table.classList.remove('d-none');
            emptyState.classList.add('d-none');

            // Pagination
            const perPage = state.settings.itemsPerPage || 10;
            const totalPages = Math.ceil(filtered.length / perPage);
            if (state.currentPage > totalPages) state.currentPage = totalPages;
            const start = (state.currentPage - 1) * perPage;
            const pageItems = filtered.slice(start, start + perPage);

            // Build rows
            tbody.innerHTML = pageItems.map(product => {
                const images = product.images || [];
                const thumbHtml = images.length > 0
                    ? `<img src="${images[0]}" alt="${Utils.escapeHtml(product.name)}" class="product-thumb" onclick="App.viewImage('${images[0].replace(/'/g, "\\'")}')" title="Click to view full size">`
                    : `<div class="product-thumb d-flex align-items-center justify-content-center bg-light text-muted"><i class="bi bi-image"></i></div>`;

                let cfHtml = '';
                state.customFields.forEach(field => {
                    const val = product.customFields && product.customFields[field.id]
                        ? Utils.escapeHtml(String(product.customFields[field.id]))
                        : '-';
                    cfHtml += `<td class="text-truncate-2" title="${val}">${val}</td>`;
                });

                return `
                    <tr>
                        <td>${thumbHtml}</td>
                        <td><strong>${Utils.escapeHtml(product.name)}</strong></td>
                        <td>${Utils.formatCurrency(product.purchasePrice)}</td>
                        <td>${Utils.formatCurrency(product.shippingFee)}</td>
                        <td class="fw-semibold">${Utils.formatCurrency(product.totalCost)}</td>
                        <td class="text-success">${Utils.formatCurrency(product.profit)}</td>
                        <td class="fw-bold">${Utils.formatCurrency(product.sellingPrice)}</td>
                        ${cfHtml}
                        <td class="text-truncate-2" style="max-width: 150px;" title="${Utils.escapeHtml(product.notes || '')}">${Utils.escapeHtml(product.notes || '-')}</td>
                        <td class="text-nowrap">${Utils.formatDate(product.createdAt)}</td>
                        <td class="text-nowrap">
                            <button class="btn btn-sm btn-outline-info" onclick="App.viewProduct('${product.id}')" title="View">
                                <i class="bi bi-eye"></i>
                            </button>
                            <button class="btn btn-sm btn-outline-primary" onclick="App.editProduct('${product.id}')" title="Edit">
                                <i class="bi bi-pencil"></i>
                            </button>
                            <button class="btn btn-sm btn-outline-danger" onclick="App.confirmDelete('${product.id}')" title="Delete">
                                <i class="bi bi-trash"></i>
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');

            // Update count
            document.getElementById('productCount').textContent = `${filtered.length} product${filtered.length !== 1 ? 's' : ''}`;

            // Render pagination
            this.renderPagination(totalPages);
        },

        // Render pagination controls
        renderPagination(totalPages) {
            const container = document.getElementById('pagination');
            if (totalPages <= 1) {
                container.innerHTML = '';
                return;
            }

            let html = '';

            // Previous button
            html += `<li class="page-item ${state.currentPage === 1 ? 'disabled' : ''}">
                <a class="page-link" href="#" onclick="App.goToPage(${state.currentPage - 1})"><i class="bi bi-chevron-left"></i></a>
            </li>`;

            // Page numbers
            const maxVisible = 5;
            let startPage = Math.max(1, state.currentPage - Math.floor(maxVisible / 2));
            let endPage = Math.min(totalPages, startPage + maxVisible - 1);
            if (endPage - startPage < maxVisible - 1) {
                startPage = Math.max(1, endPage - maxVisible + 1);
            }

            if (startPage > 1) {
                html += `<li class="page-item"><a class="page-link" href="#" onclick="App.goToPage(1)">1</a></li>`;
                if (startPage > 2) html += `<li class="page-item disabled"><span class="page-link">...</span></li>`;
            }

            for (let i = startPage; i <= endPage; i++) {
                html += `<li class="page-item ${i === state.currentPage ? 'active' : ''}">
                    <a class="page-link" href="#" onclick="App.goToPage(${i})">${i}</a>
                </li>`;
            }

            if (endPage < totalPages) {
                if (endPage < totalPages - 1) html += `<li class="page-item disabled"><span class="page-link">...</span></li>`;
                html += `<li class="page-item"><a class="page-link" href="#" onclick="App.goToPage(${totalPages})">${totalPages}</a></li>`;
            }

            // Next button
            html += `<li class="page-item ${state.currentPage === totalPages ? 'disabled' : ''}">
                <a class="page-link" href="#" onclick="App.goToPage(${state.currentPage + 1})"><i class="bi bi-chevron-right"></i></a>
            </li>`;

            container.innerHTML = html;
        },

        // Add or update a product
        saveProduct(data) {
            if (state.editingProductId) {
                // Update existing
                const idx = state.products.findIndex(p => p.id === state.editingProductId);
                if (idx !== -1) {
                    state.products[idx] = {
                        ...state.products[idx],
                        ...data,
                        updatedAt: new Date().toISOString()
                    };
                    UI.showToast('Product updated successfully');
                }
            } else {
                // Add new
                const product = {
                    id: Utils.generateId(),
                    ...data,
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString()
                };
                state.products.unshift(product);
                UI.showToast('Product added successfully');
            }

            this.save();
            Dashboard.updateStats();
            this.renderTable();
            this.renderRecentProducts();
        },

        // Delete a product
        deleteProduct(id) {
            state.products = state.products.filter(p => p.id !== id);
            this.save();
            Dashboard.updateStats();
            this.renderTable();
            this.renderRecentProducts();
            UI.showToast('Product deleted', 'info');
        },

        // Render recent products on dashboard
        renderRecentProducts() {
            const tbody = document.getElementById('recentProductsBody');
            const recent = [...state.products].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5);

            if (recent.length === 0) {
                tbody.innerHTML = `<tr><td colspan="5" class="text-center py-4 text-muted">No products added yet</td></tr>`;
                return;
            }

            tbody.innerHTML = recent.map(product => {
                const images = product.images || [];
                const thumbHtml = images.length > 0
                    ? `<img src="${images[0]}" alt="" class="product-thumb" onclick="App.viewImage('${images[0].replace(/'/g, "\\'")}')" style="cursor:pointer">`
                    : `<div class="product-thumb d-flex align-items-center justify-content-center bg-light text-muted"><i class="bi bi-image"></i></div>`;

                return `
                    <tr>
                        <td>${thumbHtml}</td>
                        <td>${Utils.escapeHtml(product.name)}</td>
                        <td>${Utils.formatCurrency(product.totalCost)}</td>
                        <td>${Utils.formatCurrency(product.sellingPrice)}</td>
                        <td>${Utils.formatDate(product.createdAt)}</td>
                    </tr>
                `;
            }).join('');
        }
    };

    // =====================================================
    // IMAGE HANDLING
    // =====================================================
    const Images = {
        // Add images to current set
        async addFiles(files) {
            for (const file of files) {
                if (!file.type.startsWith('image/')) continue;
                if (file.size > 2 * 1024 * 1024) {
                    UI.showToast(`${file.name} is too large (max 2MB)`, 'warning');
                    continue;
                }
                try {
                    const base64 = await Utils.compressImage(file);
                    state.currentImages.push(base64);
                } catch (e) {
                    UI.showToast(`Failed to process ${file.name}`, 'danger');
                }
            }
            this.renderPreview();
        },

        // Remove image by index
        removeImage(index) {
            state.currentImages.splice(index, 1);
            this.renderPreview();
        },

        // Render image preview grid
        renderPreview() {
            const container = document.getElementById('imagePreviewGrid');
            container.innerHTML = state.currentImages.map((img, idx) => `
                <div class="image-preview-item">
                    <img src="${img}" alt="Preview">
                    <button type="button" class="remove-image" onclick="App.removeImage(${idx})">
                        <i class="bi bi-x"></i>
                    </button>
                </div>
            `).join('');
        },

        // Clear current images
        clear() {
            state.currentImages = [];
            this.renderPreview();
        },

        // Set images for editing
        set(images) {
            state.currentImages = images ? [...images] : [];
            this.renderPreview();
        }
    };

    // =====================================================
    // DASHBOARD
    // =====================================================
    const Dashboard = {
        // Update dashboard statistics
        updateStats() {
            const totalProducts = state.products.length;
            const totalCost = state.products.reduce((sum, p) => sum + (parseFloat(p.totalCost) || 0), 0);
            const totalRevenue = state.products.reduce((sum, p) => sum + (parseFloat(p.sellingPrice) || 0), 0);
            const totalProfit = state.products.reduce((sum, p) => sum + (parseFloat(p.profit) || 0), 0);

            document.getElementById('statTotalProducts').textContent = totalProducts;
            document.getElementById('statTotalCost').textContent = Utils.formatCurrency(totalCost);
            document.getElementById('statTotalRevenue').textContent = Utils.formatCurrency(totalRevenue);
            document.getElementById('statTotalProfit').textContent = Utils.formatCurrency(totalProfit);
        }
    };

    // =====================================================
    // NAVIGATION
    // =====================================================
    const Navigation = {
        // Navigate to a page
        goTo(page) {
            // Update sidebar active state
            document.querySelectorAll('.sidebar-nav .nav-link').forEach(link => {
                link.classList.toggle('active', link.dataset.page === page);
            });

            // Show target page
            document.querySelectorAll('.page-content').forEach(content => {
                content.classList.toggle('active', content.id === `page-${page}`);
            });

            // Update title
            const titles = {
                'dashboard': 'Dashboard',
                'products': 'All Products',
                'add-product': state.editingProductId ? 'Edit Product' : 'Add New Product',
                'custom-fields': 'Custom Fields',
                'export': 'Export & Print',
                'settings': 'Settings'
            };
            UI.updateTitle(titles[page] || 'Dashboard');

            // Close sidebar on mobile
            closeSidebar();

            // Page-specific actions
            if (page === 'add-product' && !state.editingProductId) {
                resetProductForm();
            }
            if (page === 'products') {
                Products.renderTable();
            }
        }
    };

    // =====================================================
    // EXPORT FUNCTIONS
    // =====================================================
    const Export = {
        // Get export data (array of objects)
        getExportData() {
            return state.products.map(product => {
                const row = {
                    'Item Name': product.name,
                    'Purchase Price': parseFloat(product.purchasePrice) || 0,
                    'Shipping Fee': parseFloat(product.shippingFee) || 0,
                    'Total Cost': parseFloat(product.totalCost) || 0,
                    'Profit': parseFloat(product.profit) || 0,
                    'Selling Price': parseFloat(product.sellingPrice) || 0,
                    'Notes': product.notes || ''
                };

                // Add custom field values
                state.customFields.forEach(field => {
                    row[field.name] = (product.customFields && product.customFields[field.id]) || '';
                });

                row['Date Added'] = Utils.formatDate(product.createdAt);
                return row;
            });
        },

        // Export to PDF
        async toPdf() {
            if (state.products.length === 0) {
                UI.showToast('No products to export', 'warning');
                return;
            }

            UI.showLoading();

            try {
                const { jsPDF } = window.jspdf;
                const doc = new jsPDF('landscape');

                // Company name and title
                doc.setFontSize(18);
                doc.text(state.settings.companyName || 'Inventory Report', 14, 20);

                doc.setFontSize(10);
                doc.text(`Generated: ${Utils.formatDateTime(new Date())}`, 14, 28);

                // Summary
                const totalCost = state.products.reduce((s, p) => s + (p.totalCost || 0), 0);
                const totalRevenue = state.products.reduce((s, p) => s + (p.sellingPrice || 0), 0);
                const totalProfit = state.products.reduce((s, p) => s + (p.profit || 0), 0);

                doc.setFontSize(11);
                doc.text(`Total Products: ${state.products.length}`, 14, 36);
                doc.text(`Total Cost: ${Utils.formatCurrency(totalCost)}`, 80, 36);
                doc.text(`Total Revenue: ${Utils.formatCurrency(totalRevenue)}`, 150, 36);
                doc.text(`Total Profit: ${Utils.formatCurrency(totalProfit)}`, 220, 36);

                // Table headers
                const headers = ['Item Name', 'Purchase', 'Shipping', 'Total Cost', 'Profit', 'Selling Price'];
                state.customFields.forEach(f => headers.push(f.name));
                headers.push('Notes', 'Date Added');

                // Table data
                const data = state.products.map(p => {
                    const row = [
                        p.name,
                        Utils.formatCurrency(p.purchasePrice),
                        Utils.formatCurrency(p.shippingFee),
                        Utils.formatCurrency(p.totalCost),
                        Utils.formatCurrency(p.profit),
                        Utils.formatCurrency(p.sellingPrice)
                    ];
                    state.customFields.forEach(f => {
                        row.push((p.customFields && p.customFields[f.id]) || '-');
                    });
                    row.push(p.notes || '-', Utils.formatDate(p.createdAt));
                    return row;
                });

                doc.autoTable({
                    head: [headers],
                    body: data,
                    startY: 42,
                    styles: { fontSize: 8, cellPadding: 3 },
                    headStyles: { fillColor: [59, 130, 246] },
                    alternateRowStyles: { fillColor: [241, 245, 249] },
                    margin: { left: 14, right: 14 }
                });

                doc.save(`Inventory_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
                UI.showToast('PDF exported successfully');
            } catch (e) {
                console.error('PDF export error:', e);
                UI.showToast('Failed to export PDF', 'danger');
            }

            UI.hideLoading();
        },

        // Export to Excel
        async toExcel() {
            if (state.products.length === 0) {
                UI.showToast('No products to export', 'warning');
                return;
            }

            try {
                const wb = XLSX.utils.book_new();

                // Summary sheet
                const totalCost = state.products.reduce((s, p) => s + (p.totalCost || 0), 0);
                const totalRevenue = state.products.reduce((s, p) => s + (p.sellingPrice || 0), 0);
                const totalProfit = state.products.reduce((s, p) => s + (p.profit || 0), 0);

                const summaryData = [
                    ['Inventory Summary Report'],
                    [`Company: ${state.settings.companyName}`],
                    [`Generated: ${Utils.formatDateTime(new Date())}`],
                    [],
                    ['Total Products', state.products.length],
                    ['Total Inventory Cost', Utils.formatCurrency(totalCost)],
                    ['Total Expected Revenue', Utils.formatCurrency(totalRevenue)],
                    ['Total Expected Profit', Utils.formatCurrency(totalProfit)]
                ];
                const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
                XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

                // Products sheet
                const wsProducts = XLSX.utils.json_to_sheet(this.getExportData());
                XLSX.utils.book_append_sheet(wb, wsProducts, 'Products');

                XLSX.writeFile(wb, `Inventory_${new Date().toISOString().slice(0, 10)}.xlsx`);
                UI.showToast('Excel exported successfully');
            } catch (e) {
                console.error('Excel export error:', e);
                UI.showToast('Failed to export Excel', 'danger');
            }
        },

        // Export to CSV
        async toCsv() {
            if (state.products.length === 0) {
                UI.showToast('No products to export', 'warning');
                return;
            }

            try {
                const data = this.getExportData();
                const headers = Object.keys(data[0]);

                let csv = headers.join(',') + '\n';
                data.forEach(row => {
                    csv += headers.map(h => {
                        const val = String(row[h] || '').replace(/"/g, '""');
                        return `"${val}"`;
                    }).join(',') + '\n';
                });

                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `Inventory_${new Date().toISOString().slice(0, 10)}.csv`;
                a.click();
                URL.revokeObjectURL(url);
                UI.showToast('CSV exported successfully');
            } catch (e) {
                console.error('CSV export error:', e);
                UI.showToast('Failed to export CSV', 'danger');
            }
        },

        // Export as PNG image
        async toPng() {
            if (state.products.length === 0) {
                UI.showToast('No products to export', 'warning');
                return;
            }

            UI.showLoading();

            try {
                const container = document.getElementById('exportReportContainer');
                const totalCost = state.products.reduce((s, p) => s + (p.totalCost || 0), 0);
                const totalRevenue = state.products.reduce((s, p) => s + (p.sellingPrice || 0), 0);
                const totalProfit = state.products.reduce((s, p) => s + (p.profit || 0), 0);

                let headers = '<th>Item Name</th><th>Purchase</th><th>Shipping</th><th>Total Cost</th><th>Profit</th><th>Selling Price</th>';
                state.customFields.forEach(f => {
                    headers += `<th>${Utils.escapeHtml(f.name)}</th>`;
                });
                headers += '<th>Notes</th><th>Date Added</th>';

                let rows = '';
                state.products.forEach(p => {
                    rows += `<tr>
                        <td>${Utils.escapeHtml(p.name)}</td>
                        <td>${Utils.formatCurrency(p.purchasePrice)}</td>
                        <td>${Utils.formatCurrency(p.shippingFee)}</td>
                        <td>${Utils.formatCurrency(p.totalCost)}</td>
                        <td>${Utils.formatCurrency(p.profit)}</td>
                        <td>${Utils.formatCurrency(p.sellingPrice)}</td>`;
                    state.customFields.forEach(f => {
                        rows += `<td>${Utils.escapeHtml((p.customFields && p.customFields[f.id]) || '-')}</td>`;
                    });
                    rows += `<td>${Utils.escapeHtml(p.notes || '-')}</td>
                        <td>${Utils.formatDate(p.createdAt)}</td>
                    </tr>`;
                });

                container.innerHTML = `
                    <h2>${Utils.escapeHtml(state.settings.companyName || 'Inventory Report')}</h2>
                    <p>Generated: ${Utils.formatDateTime(new Date())}</p>
                    <div style="display:flex;gap:2rem;margin-bottom:1rem;">
                        <div><strong>Products:</strong> ${state.products.length}</div>
                        <div><strong>Total Cost:</strong> ${Utils.formatCurrency(totalCost)}</div>
                        <div><strong>Revenue:</strong> ${Utils.formatCurrency(totalRevenue)}</div>
                        <div><strong>Profit:</strong> ${Utils.formatCurrency(totalProfit)}</div>
                    </div>
                    <table>
                        <thead><tr>${headers}</tr></thead>
                        <tbody>${rows}</tbody>
                    </table>
                `;
                container.classList.remove('d-none');

                const canvas = await html2canvas(container, {
                    scale: 2,
                    backgroundColor: '#ffffff',
                    useCORS: true
                });

                container.classList.add('d-none');

                const link = document.createElement('a');
                link.download = `Inventory_${new Date().toISOString().slice(0, 10)}.png`;
                link.href = canvas.toDataURL('image/png');
                link.click();
                UI.showToast('PNG exported successfully');
            } catch (e) {
                console.error('PNG export error:', e);
                UI.showToast('Failed to export PNG', 'danger');
            }

            UI.hideLoading();
        },

        // Print report
        printReport() {
            if (state.products.length === 0) {
                UI.showToast('No products to print', 'warning');
                return;
            }

            const container = document.getElementById('printContainer');
            const totalCost = state.products.reduce((s, p) => s + (p.totalCost || 0), 0);
            const totalRevenue = state.products.reduce((s, p) => s + (p.sellingPrice || 0), 0);
            const totalProfit = state.products.reduce((s, p) => s + (p.profit || 0), 0);

            let headers = '<th>Item Name</th><th>Purchase</th><th>Shipping</th><th>Total Cost</th><th>Profit</th><th>Selling Price</th>';
            state.customFields.forEach(f => {
                headers += `<th>${Utils.escapeHtml(f.name)}</th>`;
            });
            headers += '<th>Notes</th><th>Date Added</th>';

            let rows = '';
            state.products.forEach(p => {
                rows += `<tr>
                    <td>${Utils.escapeHtml(p.name)}</td>
                    <td>${Utils.formatCurrency(p.purchasePrice)}</td>
                    <td>${Utils.formatCurrency(p.shippingFee)}</td>
                    <td>${Utils.formatCurrency(p.totalCost)}</td>
                    <td>${Utils.formatCurrency(p.profit)}</td>
                    <td>${Utils.formatCurrency(p.sellingPrice)}</td>`;
                state.customFields.forEach(f => {
                    rows += `<td>${Utils.escapeHtml((p.customFields && p.customFields[f.id]) || '-')}</td>`;
                });
                rows += `<td>${Utils.escapeHtml(p.notes || '-')}</td>
                    <td>${Utils.formatDate(p.createdAt)}</td>
                </tr>`;
            });

            container.innerHTML = `
                <div style="padding: 2rem; font-family: Arial, sans-serif;">
                    <h1 style="margin-bottom: 0.5rem;">${Utils.escapeHtml(state.settings.companyName || 'Inventory Report')}</h1>
                    <p style="color: #666;">Generated: ${Utils.formatDateTime(new Date())}</p>
                    <hr>
                    <div style="display: flex; gap: 3rem; margin: 1rem 0;">
                        <div><strong>Total Products:</strong> ${state.products.length}</div>
                        <div><strong>Total Cost:</strong> ${Utils.formatCurrency(totalCost)}</div>
                        <div><strong>Total Revenue:</strong> ${Utils.formatCurrency(totalRevenue)}</div>
                        <div><strong>Total Profit:</strong> ${Utils.formatCurrency(totalProfit)}</div>
                    </div>
                    <hr>
                    <table style="width: 100%; border-collapse: collapse; font-size: 0.85rem;">
                        <thead>
                            <tr style="background: #f1f5f9;">${headers}</tr>
                        </thead>
                        <tbody>
                            ${rows}
                        </tbody>
                    </table>
                </div>
            `;

            container.classList.remove('d-none');
            window.print();
            setTimeout(() => container.classList.add('d-none'), 1000);
        }
    };

    // =====================================================
    // SETTINGS MANAGEMENT
    // =====================================================
    const Settings = {
        load() {
            state.settings = { ...DEFAULT_SETTINGS, ...Storage.get(STORAGE_KEYS.SETTINGS, {}) };
            // Apply settings to form
            document.getElementById('companyName').value = state.settings.companyName || '';
            document.getElementById('currencySymbol').value = state.settings.currencySymbol || 'GH\u20B5';
            document.getElementById('itemsPerPage').value = state.settings.itemsPerPage || 10;

            // Update UI
            updateCompanyDisplay();
        },

        save() {
            state.settings.companyName = document.getElementById('companyName').value.trim() || 'My Inventory';
            state.settings.currencySymbol = document.getElementById('currencySymbol').value.trim() || 'GH\u20B5';
            state.settings.itemsPerPage = parseInt(document.getElementById('itemsPerPage').value) || 10;

            Storage.set(STORAGE_KEYS.SETTINGS, state.settings);
            updateCompanyDisplay();
            Dashboard.updateStats();
            Products.renderTable();
            UI.showToast('Settings saved');
        }
    };

    // =====================================================
    // BACKUP & RESTORE
    // =====================================================
    const Backup = {
        // Export all data as JSON
        download() {
            const data = {
                version: '1.0.0',
                exportedAt: new Date().toISOString(),
                settings: state.settings,
                customFields: state.customFields,
                products: state.products
            };

            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Inventory_Backup_${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
            UI.showToast('Backup downloaded');
        },

        // Restore from JSON file
        async restore(file) {
            try {
                const text = await file.text();
                const data = JSON.parse(text);

                if (!data.products || !data.customFields) {
                    UI.showToast('Invalid backup file', 'danger');
                    return;
                }

                if (confirm('This will replace all current data with the backup. Continue?')) {
                    state.products = data.products || [];
                    state.customFields = data.customFields || [];
                    if (data.settings) state.settings = { ...state.settings, ...data.settings };

                    Storage.set(STORAGE_KEYS.PRODUCTS, state.products);
                    Storage.set(STORAGE_KEYS.CUSTOM_FIELDS, state.customFields);
                    Storage.set(STORAGE_KEYS.SETTINGS, state.settings);

                    // Refresh all UI
                    CustomFields.renderList();
                    CustomFields.renderFormFields();
                    CustomFields.renderTableHeaders();
                    CustomFields.renderFilterFields();
                    Products.renderTable();
                    Products.renderRecentProducts();
                    Dashboard.updateStats();
                    Settings.load();

                    UI.showToast('Backup restored successfully');
                }
            } catch (e) {
                console.error('Restore error:', e);
                UI.showToast('Failed to restore backup', 'danger');
            }
        },

        // Clear all data
        async clearAll() {
            if (confirm('WARNING: This will permanently delete ALL products, custom fields, and settings. This cannot be undone!')) {
                if (confirm('Are you absolutely sure? Type "yes" mentally and click OK.')) {
                    Storage.remove(STORAGE_KEYS.PRODUCTS);
                    Storage.remove(STORAGE_KEYS.CUSTOM_FIELDS);
                    // Don't remove settings to keep theme preference

                    state.products = [];
                    state.customFields = [];

                    CustomFields.renderList();
                    CustomFields.renderFormFields();
                    CustomFields.renderTableHeaders();
                    CustomFields.renderFilterFields();
                    Products.renderTable();
                    Products.renderRecentProducts();
                    Dashboard.updateStats();

                    UI.showToast('All data cleared', 'info');
                }
            }
        }
    };

    // =====================================================
    // THEME MANAGEMENT
    // =====================================================
    const Theme = {
        init() {
            const saved = Storage.get(STORAGE_KEYS.THEME, 'light');
            this.apply(saved);
        },

        toggle() {
            const current = document.documentElement.getAttribute('data-theme');
            const next = current === 'dark' ? 'light' : 'dark';
            this.apply(next);
            Storage.set(STORAGE_KEYS.THEME, next);
        },

        apply(theme) {
            document.documentElement.setAttribute('data-theme', theme);
            const icon = document.getElementById('themeIcon');
            if (icon) {
                icon.className = theme === 'dark' ? 'bi bi-sun-fill' : 'bi bi-moon-fill';
            }
        }
    };

    // =====================================================
    // HELPER FUNCTIONS (exposed to global for inline handlers)
    // =====================================================

    // Sidebar controls
    function openSidebar() {
        document.getElementById('sidebar').classList.add('show');
        document.getElementById('sidebarOverlay').classList.add('active');
    }

    function closeSidebar() {
        document.getElementById('sidebar').classList.remove('show');
        document.getElementById('sidebarOverlay').classList.remove('active');
    }

    // Update company name display in header
    function updateCompanyDisplay() {
        const el = document.getElementById('headerCompanyName');
        if (el) {
            el.textContent = state.settings.companyName || '';
            el.style.display = state.settings.companyName ? '' : 'none';
        }
    }

    // Reset product form
    function resetProductForm() {
        document.getElementById('productForm').reset();
        document.getElementById('editProductId').value = '';
        document.getElementById('formTitle').innerHTML = '<i class="bi bi-plus-circle me-2"></i>Add New Product';
        document.getElementById('saveProductBtn').innerHTML = '<i class="bi bi-check-circle me-1"></i>Save Product';
        state.editingProductId = null;
        state.currentImages = [];
        Images.renderPreview();
        CustomFields.renderFormFields();
        calculateTotals();
    }

    // Calculate totals from form inputs
    function calculateTotals() {
        const purchase = parseFloat(document.getElementById('purchasePrice').value) || 0;
        const shipping = parseFloat(document.getElementById('shippingFee').value) || 0;
        const profit = parseFloat(document.getElementById('desiredProfit').value) || 0;

        const totalCost = purchase + shipping;
        const sellingPrice = totalCost + profit;

        document.getElementById('totalCost').value = Utils.formatCurrency(totalCost).replace(/[^0-9.]/g, '') || '0.00';
        document.getElementById('sellingPrice').value = Utils.formatCurrency(sellingPrice).replace(/[^0-9.]/g, '') || '0.00';

        // Update display with formatted values
        document.getElementById('totalCost').value = totalCost.toFixed(2);
        document.getElementById('sellingPrice').value = sellingPrice.toFixed(2);
    }

    // Collect custom field values from form
    function getCustomFieldValues() {
        const values = {};
        document.querySelectorAll('.custom-field-input').forEach(input => {
            const fieldId = input.dataset.fieldId;
            values[fieldId] = input.value;
        });
        return values;
    }

    // =====================================================
    // GLOBAL APP OBJECT (for inline onclick handlers)
    // =====================================================
    window.App = {
        // Navigation
        navigate(page) {
            Navigation.goTo(page);
        },

        goToPage(page) {
            state.currentPage = page;
            Products.renderTable();
        },

        // Product actions
        viewProduct(id) {
            const product = state.products.find(p => p.id === id);
            if (!product) return;

            const body = document.getElementById('viewProductBody');
            let imagesHtml = '';
            if (product.images && product.images.length > 0) {
                imagesHtml = `
                    <div class="view-detail-row">
                        <div class="view-detail-label">Images</div>
                        <div class="view-detail-value">
                            <div class="view-images">
                                ${product.images.map(img => `<img src="${img}" onclick="App.viewImage('${img.replace(/'/g, "\\'")}')" alt="Product image">`).join('')}
                            </div>
                        </div>
                    </div>
                `;
            }

            let customFieldsHtml = '';
            state.customFields.forEach(field => {
                const val = product.customFields && product.customFields[field.id]
                    ? Utils.escapeHtml(String(product.customFields[field.id]))
                    : '-';
                customFieldsHtml += `
                    <div class="view-detail-row">
                        <div class="view-detail-label">${Utils.escapeHtml(field.name)}</div>
                        <div class="view-detail-value">${val}</div>
                    </div>
                `;
            });

            body.innerHTML = `
                ${imagesHtml}
                <div class="view-detail-row">
                    <div class="view-detail-label">Item Name</div>
                    <div class="view-detail-value"><strong>${Utils.escapeHtml(product.name)}</strong></div>
                </div>
                <div class="view-detail-row">
                    <div class="view-detail-label">Purchase Price</div>
                    <div class="view-detail-value">${Utils.formatCurrency(product.purchasePrice)}</div>
                </div>
                <div class="view-detail-row">
                    <div class="view-detail-label">Shipping Fee</div>
                    <div class="view-detail-value">${Utils.formatCurrency(product.shippingFee)}</div>
                </div>
                <div class="view-detail-row">
                    <div class="view-detail-label">Total Cost</div>
                    <div class="view-detail-value fw-bold">${Utils.formatCurrency(product.totalCost)}</div>
                </div>
                <div class="view-detail-row">
                    <div class="view-detail-label">Desired Profit</div>
                    <div class="view-detail-value text-success">${Utils.formatCurrency(product.profit)}</div>
                </div>
                <div class="view-detail-row">
                    <div class="view-detail-label">Selling Price</div>
                    <div class="view-detail-value fw-bold text-primary">${Utils.formatCurrency(product.sellingPrice)}</div>
                </div>
                ${customFieldsHtml}
                <div class="view-detail-row">
                    <div class="view-detail-label">Notes</div>
                    <div class="view-detail-value">${Utils.escapeHtml(product.notes || '-')}</div>
                </div>
                <div class="view-detail-row">
                    <div class="view-detail-label">Date Added</div>
                    <div class="view-detail-value">${Utils.formatDate(product.createdAt)}</div>
                </div>
                <div class="view-detail-row">
                    <div class="view-detail-label">Last Updated</div>
                    <div class="view-detail-value">${Utils.formatDate(product.updatedAt)}</div>
                </div>
            `;

            // Set edit button
            document.getElementById('editFromView').onclick = () => {
                bootstrap.Modal.getInstance(document.getElementById('viewProductModal')).hide();
                App.editProduct(id);
            };

            new bootstrap.Modal(document.getElementById('viewProductModal')).show();
        },

        editProduct(id) {
            const product = state.products.find(p => p.id === id);
            if (!product) return;

            state.editingProductId = id;

            // Navigate to add-product page
            Navigation.goTo('add-product');

            // Populate form
            document.getElementById('editProductId').value = id;
            document.getElementById('formTitle').innerHTML = '<i class="bi bi-pencil me-2"></i>Edit Product';
            document.getElementById('saveProductBtn').innerHTML = '<i class="bi bi-check-circle me-1"></i>Update Product';
            document.getElementById('itemName').value = product.name;
            document.getElementById('purchasePrice').value = product.purchasePrice;
            document.getElementById('shippingFee').value = product.shippingFee || 0;
            document.getElementById('desiredProfit').value = product.profit;
            document.getElementById('notes').value = product.notes || '';

            // Set images
            Images.set(product.images);

            // Re-render custom fields with values
            CustomFields.renderFormFields();

            // Calculate totals
            calculateTotals();
        },

        confirmDelete(id) {
            const product = state.products.find(p => p.id === id);
            if (!product) return;

            state.deleteProductId = id;
            document.getElementById('deleteItemName').textContent = product.name;
            new bootstrap.Modal(document.getElementById('confirmDeleteModal')).show();
        },

        deleteConfirmed() {
            if (state.deleteProductId) {
                Products.deleteProduct(state.deleteProductId);
                state.deleteProductId = null;
            }
        },

        viewImage(src) {
            document.getElementById('fullImage').src = src;
            new bootstrap.Modal(document.getElementById('imageViewerModal')).show();
        },

        removeImage(index) {
            Images.removeImage(index);
        },

        // Custom field actions
        deleteField(id) {
            if (confirm('Delete this field? Data in this field will be lost for all products.')) {
                CustomFields.delete(id);
            }
        },

        editField(id) {
            const field = state.customFields.find(f => f.id === id);
            if (!field) return;

            const newName = prompt('Enter new field name:', field.name);
            if (newName && newName.trim()) {
                CustomFields.rename(id, newName);
            }
        },

        moveFieldUp(id) {
            CustomFields.moveUp(id);
        },

        moveFieldDown(id) {
            CustomFields.moveDown(id);
        }
    };

    // =====================================================
    // EVENT LISTENERS & INITIALIZATION
    // =====================================================
    function initEventListeners() {
        // Sidebar navigation
        document.querySelectorAll('.sidebar-nav .nav-link, [data-page]').forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const page = link.dataset.page || link.getAttribute('data-page');
                if (page) Navigation.goTo(page);
            });
        });

        // Sidebar toggle (mobile)
        document.getElementById('sidebarOpen').addEventListener('click', openSidebar);
        document.getElementById('sidebarClose').addEventListener('click', closeSidebar);
        document.getElementById('sidebarOverlay').addEventListener('click', closeSidebar);

        // Theme toggle
        document.getElementById('themeToggle').addEventListener('click', () => Theme.toggle());

        // Product form calculations
        document.querySelectorAll('.calc-field').forEach(input => {
            input.addEventListener('input', calculateTotals);
        });

        // Product form submission
        document.getElementById('productForm').addEventListener('submit', (e) => {
            e.preventDefault();

            // Validate required fields
            const name = document.getElementById('itemName').value.trim();
            const purchasePrice = parseFloat(document.getElementById('purchasePrice').value);
            const desiredProfit = parseFloat(document.getElementById('desiredProfit').value);

            if (!name) {
                UI.showToast('Please enter an item name', 'warning');
                return;
            }
            if (isNaN(purchasePrice) || purchasePrice < 0) {
                UI.showToast('Please enter a valid purchase price', 'warning');
                return;
            }
            if (isNaN(desiredProfit) || desiredProfit < 0) {
                UI.showToast('Please enter a valid profit amount', 'warning');
                return;
            }

            // Validate required custom fields
            const customFieldInputs = document.querySelectorAll('.custom-field-input[required]');
            for (const input of customFieldInputs) {
                if (!input.value.trim()) {
                    const label = input.closest('.col-md-6').querySelector('.form-label');
                    UI.showToast(`${label.textContent} is required`, 'warning');
                    return;
                }
            }

            const shippingFee = parseFloat(document.getElementById('shippingFee').value) || 0;
            const totalCost = purchasePrice + shippingFee;
            const sellingPrice = totalCost + desiredProfit;

            const data = {
                name,
                purchasePrice,
                shippingFee,
                totalCost,
                profit: desiredProfit,
                sellingPrice,
                notes: document.getElementById('notes').value.trim(),
                images: [...state.currentImages],
                customFields: getCustomFieldValues()
            };

            Products.saveProduct(data);

            // Reset form
            resetProductForm();

            // Go to products page
            Navigation.goTo('products');
        });

        // Cancel edit
        document.getElementById('cancelEditBtn').addEventListener('click', () => {
            resetProductForm();
            Navigation.goTo('products');
        });

        // Image upload
        const uploadArea = document.getElementById('uploadArea');
        const imageInput = document.getElementById('imageInput');

        uploadArea.addEventListener('click', () => imageInput.click());

        uploadArea.addEventListener('dragover', (e) => {
            e.preventDefault();
            uploadArea.classList.add('dragover');
        });

        uploadArea.addEventListener('dragleave', () => {
            uploadArea.classList.remove('dragover');
        });

        uploadArea.addEventListener('drop', (e) => {
            e.preventDefault();
            uploadArea.classList.remove('dragover');
            if (e.dataTransfer.files.length) {
                Images.addFiles(e.dataTransfer.files);
            }
        });

        imageInput.addEventListener('change', () => {
            if (imageInput.files.length) {
                Images.addFiles(imageInput.files);
                imageInput.value = '';
            }
        });

        // Search input
        document.getElementById('searchInput').addEventListener('input', (e) => {
            state.filters.search = e.target.value;
            state.currentPage = 1;
            Products.renderTable();
        });

        // Date filters
        document.getElementById('filterDateFrom').addEventListener('change', (e) => {
            state.filters.dateFrom = e.target.value;
            state.currentPage = 1;
            Products.renderTable();
        });

        document.getElementById('filterDateTo').addEventListener('change', (e) => {
            state.filters.dateTo = e.target.value;
            state.currentPage = 1;
            Products.renderTable();
        });

        // Sort select
        document.getElementById('sortSelect').addEventListener('change', (e) => {
            state.filters.sort = e.target.value;
            state.currentPage = 1;
            Products.renderTable();
        });

        // Clear filters
        document.getElementById('clearFilters').addEventListener('click', () => {
            state.filters = {
                search: '',
                dateFrom: '',
                dateTo: '',
                sort: '',
                customFields: {}
            };
            document.getElementById('searchInput').value = '';
            document.getElementById('filterDateFrom').value = '';
            document.getElementById('filterDateTo').value = '';
            document.getElementById('sortSelect').value = '';
            document.querySelectorAll('[data-cf-filter]').forEach(input => input.value = '');
            Products.renderTable();
        });

        // Custom field filter inputs (delegated)
        document.getElementById('customFieldFilters').addEventListener('input', (e) => {
            if (e.target.dataset.cfFilter) {
                state.filters.customFields[e.target.dataset.cfFilter] = e.target.value;
                state.currentPage = 1;
                Products.renderTable();
            }
        });

        // Custom field form submission
        document.getElementById('customFieldForm').addEventListener('submit', (e) => {
            e.preventDefault();

            const name = document.getElementById('cfName').value.trim();
            const type = document.getElementById('cfType').value;
            const options = document.getElementById('cfOptions').value;
            const required = document.getElementById('cfRequired').checked;

            if (!name) {
                UI.showToast('Please enter a field name', 'warning');
                return;
            }

            // Check for duplicate names
            if (state.customFields.some(f => f.name.toLowerCase() === name.toLowerCase())) {
                UI.showToast('A field with this name already exists', 'warning');
                return;
            }

            CustomFields.add(name, type, options, required);
            e.target.reset();
            document.getElementById('cfOptionsGroup').classList.add('d-none');
        });

        // Show/hide dropdown options field
        document.getElementById('cfType').addEventListener('change', (e) => {
            const optionsGroup = document.getElementById('cfOptionsGroup');
            if (e.target.value === 'dropdown') {
                optionsGroup.classList.remove('d-none');
            } else {
                optionsGroup.classList.add('d-none');
                document.getElementById('cfOptions').value = '';
            }
        });

        // Delete confirmation
        document.getElementById('confirmDeleteBtn').addEventListener('click', () => {
            App.deleteConfirmed();
        });

        // Quick export buttons
        document.getElementById('quickExportPdf').addEventListener('click', (e) => {
            e.preventDefault();
            Export.toPdf();
        });
        document.getElementById('quickExportExcel').addEventListener('click', (e) => {
            e.preventDefault();
            Export.toExcel();
        });
        document.getElementById('quickExportCsv').addEventListener('click', (e) => {
            e.preventDefault();
            Export.toCsv();
        });

        // Export page buttons
        document.getElementById('exportPdf').addEventListener('click', Export.toPdf);
        document.getElementById('exportExcel').addEventListener('click', Export.toExcel);
        document.getElementById('exportCsv').addEventListener('click', Export.toCsv);
        document.getElementById('exportPng').addEventListener('click', Export.toPng);
        document.getElementById('printReport').addEventListener('click', Export.printReport);

        // Settings form
        document.getElementById('settingsForm').addEventListener('submit', (e) => {
            e.preventDefault();
            Settings.save();
        });

        // Backup buttons
        document.getElementById('backupData').addEventListener('click', () => Backup.download());

        document.getElementById('restoreData').addEventListener('click', () => {
            document.getElementById('restoreInput').click();
        });

        document.getElementById('restoreInput').addEventListener('change', (e) => {
            if (e.target.files.length) {
                Backup.restore(e.target.files[0]);
                e.target.value = '';
            }
        });

        // Clear all data
        document.getElementById('clearAllData').addEventListener('click', () => Backup.clearAll());
    }

    // =====================================================
    // INITIALIZE APPLICATION
    // =====================================================
    function init() {
        // Initialize theme
        Theme.init();

        // Load data from storage
        Products.load();
        CustomFields.load();
        Settings.load();

        // Initialize UI
        CustomFields.renderList();
        CustomFields.renderTableHeaders();
        CustomFields.renderFilterFields();
        CustomFields.initDragDrop();

        Dashboard.updateStats();
        Products.renderRecentProducts();
        Products.renderTable();

        // Set up event listeners
        initEventListeners();

        // Navigate to dashboard
        Navigation.goTo('dashboard');

        console.log('Inventory Manager initialized successfully');
    }

    // Run initialization when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

})();
