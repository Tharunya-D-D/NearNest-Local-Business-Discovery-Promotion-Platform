import React, { useMemo, useState } from 'react';
import { ResilientImage } from '../components/ResilientImage';
import { VendorBundlesAndVariantsPanel } from '../components/VendorGrowthWidgets';
import { VendorSidebarLayout } from '../components/VendorSidebarLayout';
import { useApp } from '../context/AppContext';
import { useVendor } from '../context/VendorContext';
import { api } from '../services/api';
import type { ProductItem } from '../types';
import {
  downloadCsvFile,
  parseProductsCsv,
  SAMPLE_PRODUCTS_CSV,
  type ParsedCsvProductRow,
} from '../utils/discovery';

export const VendorProductsPage: React.FC = () => {
  const { refreshPublicData } = useApp();
  const { activeShop, canManageActiveShop, reloadVendorData } = useVendor();

  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [formName, setFormName] = useState('');
  const [formBrand, setFormBrand] = useState('');
  const [formUnit, setFormUnit] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formPriceAmount, setFormPriceAmount] = useState('');
  const [formStockQty, setFormStockQty] = useState('10');
  const [formSku, setFormSku] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formAvailability, setFormAvailability] = useState<
    'In stock' | 'Enquiry only' | 'Out of stock'
  >('In stock');
  const [formDescription, setFormDescription] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stockBusyId, setStockBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Bulk CSV Import state
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvFileName, setCsvFileName] = useState('');
  const [csvRows, setCsvRows] = useState<ParsedCsvProductRow[]>([]);
  const [csvHeaderError, setCsvHeaderError] = useState<string | null>(null);
  const [importingCsv, setImportingCsv] = useState(false);
  const [csvProgress, setCsvProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [csvSummary, setCsvSummary] = useState<{
    succeeded: number;
    failed: string[];
  } | null>(null);

  const stockCounts = useMemo(() => {
    const all = activeShop?.products || [];
    const out = all.filter((p) => (p.stockQty ?? 0) <= 0 || p.availability === 'Out of stock').length;
    const low = all.filter(
      (p) => (p.stockQty ?? 0) > 0 && (p.stockQty ?? 0) <= 5 && p.availability !== 'Out of stock'
    ).length;
    return { all: all.length, low, out };
  }, [activeShop]);

  const shopProducts = useMemo(() => {
    if (!activeShop) return [];
    const q = search.trim().toLowerCase();
    return activeShop.products.filter((p) => {
      const qty = p.stockQty ?? 0;
      const isOut = qty <= 0 || p.availability === 'Out of stock';
      const isLow = qty > 0 && qty <= 5 && !isOut;
      if (stockFilter === 'out' && !isOut) return false;
      if (stockFilter === 'low' && !isLow) return false;
      return (
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q)
      );
    });
  }, [activeShop, search, stockFilter]);

  const openModal = (item?: ProductItem) => {
    setError(null);
    if (item) {
      setEditingId(item.id);
      setFormName(item.name);
      setFormBrand(item.brand || '');
      setFormUnit(item.unit || '');
      setFormPrice(item.price);
      setFormPriceAmount(
        item.priceAmount !== null && item.priceAmount !== undefined ? String(item.priceAmount) : ''
      );
      setFormStockQty(
        item.stockQty !== undefined && item.stockQty !== null ? String(item.stockQty) : '10'
      );
      setFormSku(item.sku || '');
      setFormCategory(item.category);
      setFormAvailability(item.availability);
      setFormDescription(item.description);
      setFormImageUrl(item.imageUrl || '');
    } else {
      setEditingId(undefined);
      setFormName('');
      setFormBrand('');
      setFormUnit('');
      setFormPrice('');
      setFormPriceAmount('');
      setFormStockQty('10');
      setFormSku('');
      setFormCategory(activeShop?.categoryName || 'Products & Services');
      setFormAvailability('In stock');
      setFormDescription('');
      setFormImageUrl('');
    }
    setModalOpen(true);
  };

  const handleUploadProductImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    setError(null);
    try {
      const res = await api.uploadImage(file);
      setFormImageUrl(res.imageUrl);
    } catch (err: any) {
      setError(err?.message || 'Image upload failed');
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop) return;
    setSaving(true);
    setError(null);
    try {
      const parsedAmount =
        formPriceAmount.trim() !== '' && Number.isFinite(Number(formPriceAmount))
          ? Number(formPriceAmount)
          : null;
      const parsedStock =
        formStockQty.trim() !== '' && Number.isFinite(Number(formStockQty))
          ? Math.max(0, Math.floor(Number(formStockQty)))
          : 0;
      const displayPrice =
        formPrice.trim() || (parsedAmount !== null ? `₹${parsedAmount}` : '');

      await api.saveVendorProduct(activeShop.id, {
        id: editingId,
        name: formName.trim(),
        brand: formBrand.trim(),
        unit: formUnit.trim(),
        price: displayPrice,
        priceAmount: parsedAmount,
        stockQty: parsedStock,
        sku: formSku.trim(),
        category: formCategory.trim() || activeShop.categoryName,
        availability: parsedStock <= 0 && formAvailability !== 'Enquiry only' ? 'Out of stock' : formAvailability,
        description: formDescription.trim(),
        imageUrl: formImageUrl.trim(),
      });
      await Promise.all([reloadVendorData(), refreshPublicData()]);
      setModalOpen(false);
    } catch (err: any) {
      setError(err?.message || 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStockChange = async (product: ProductItem, nextQty: number) => {
    if (!activeShop || !canManageActiveShop) return;
    setStockBusyId(product.id);
    setError(null);
    try {
      await api.updateVendorProductStock(activeShop.id, product.id, Math.max(0, nextQty));
      await Promise.all([reloadVendorData(), refreshPublicData()]);
    } catch (err: any) {
      setError(err?.message || 'Failed to update stock');
    } finally {
      setStockBusyId(null);
    }
  };

  const handleDelete = async (productId: string) => {
    if (!activeShop) return;
    try {
      await api.deleteVendorProduct(activeShop.id, productId);
      await Promise.all([reloadVendorData(), refreshPublicData()]);
    } catch (err: any) {
      setError(err?.message || 'Failed to delete product');
    }
  };

  const handleDownloadSampleCsv = () => {
    const blob = new Blob([`\uFEFF${SAMPLE_PRODUCTS_CSV}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nearnest-products-sample.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportCatalogCsv = () => {
    if (!activeShop) return;
    const rows: unknown[][] = [
      ['name', 'brand', 'unit', 'price', 'priceAmount', 'stockQty', 'sku', 'category', 'availability', 'description', 'imageUrl'],
      ...activeShop.products.map((p) => [
        p.name,
        p.brand || '',
        p.unit || '',
        p.price || '',
        p.priceAmount ?? '',
        p.stockQty ?? 0,
        p.sku || '',
        p.category || '',
        p.availability,
        p.description || '',
        p.imageUrl || '',
      ]),
    ];
    const safeName = activeShop.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'shop';
    downloadCsvFile(`${safeName}-catalog.csv`, rows);
  };

  const handleCsvFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeShop) return;
    setCsvSummary(null);
    setCsvHeaderError(null);
    setCsvFileName(file.name);
    const reader = new FileReader();
    reader.onerror = () => {
      setCsvHeaderError('Unable to read the selected CSV file.');
      setCsvRows([]);
    };
    reader.onload = () => {
      const content = String(reader.result || '');
      const parsed = parseProductsCsv(content, activeShop.categoryName || 'Products & Services');
      setCsvRows(parsed.rows);
      setCsvHeaderError(parsed.headerError || null);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleStartCsvImport = async () => {
    if (!activeShop || !canManageActiveShop) return;
    const validRows = csvRows.filter((r) => !r.error);
    if (validRows.length === 0) return;

    setImportingCsv(true);
    setCsvSummary(null);
    setCsvProgress({ done: 0, total: validRows.length });

    let succeeded = 0;
    const failed: string[] = [];

    for (let i = 0; i < validRows.length; i += 1) {
      const row = validRows[i];
      try {
        await api.saveVendorProduct(activeShop.id, {
          name: row.name,
          brand: row.brand,
          unit: row.unit,
          price: row.price,
          priceAmount: row.priceAmount,
          stockQty: row.stockQty,
          sku: row.sku,
          category: row.category,
          availability: row.availability,
          description: row.description,
          imageUrl: row.imageUrl,
        });
        succeeded += 1;
      } catch (err: any) {
        failed.push(`Row ${row.rowNumber} (${row.name}): ${err?.message || 'Save failed'}`);
      }
      setCsvProgress({ done: i + 1, total: validRows.length });
    }

    await Promise.all([reloadVendorData(), refreshPublicData()]);
    setCsvSummary({ succeeded, failed });
    setImportingCsv(false);
  };

  return (
    <VendorSidebarLayout
      activeSection="vendor-products"
      headerTitle="Products, pricing & live stock"
      headerRight={
        activeShop ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canManageActiveShop}
              onClick={() => {
                setCsvRows([]);
                setCsvFileName('');
                setCsvHeaderError(null);
                setCsvSummary(null);
                setCsvModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-md text-light-primary hover:bg-light-surface-container-low disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                upload_file
              </span>
              <span>Import CSV</span>
            </button>
            <button
              type="button"
              disabled={!canManageActiveShop}
              onClick={() => openModal()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50 transition-colors duration-state-change cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                add
              </span>
              <span>Add product</span>
            </button>
          </div>
        ) : undefined
      }
    >
      {activeShop && (
        <main className="flex-1 p-6 max-w-6xl w-full mx-auto flex flex-col gap-6">
          {error && !modalOpen && (
            <div className="px-4 py-2.5 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
              {error}
            </div>
          )}

          {(stockCounts.low > 0 || stockCounts.out > 0) && (
            <div className="px-4 py-3 rounded-md border border-light-outline-variant bg-warning-container/60 text-on-warning-container flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-body text-body-sm">
                <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
                  warning
                </span>
                <span>
                  {stockCounts.out > 0 && (
                    <strong>{stockCounts.out} out of stock</strong>
                  )}
                  {stockCounts.out > 0 && stockCounts.low > 0 ? ' · ' : ''}
                  {stockCounts.low > 0 && (
                    <strong>{stockCounts.low} running low (≤5 left)</strong>
                  )}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {stockCounts.low > 0 && (
                  <button
                    type="button"
                    onClick={() => setStockFilter('low')}
                    className="px-2.5 py-1 rounded bg-light-surface border border-light-outline-variant font-label text-label-sm text-light-on-surface cursor-pointer"
                  >
                    View low stock
                  </button>
                )}
                {stockCounts.out > 0 && (
                  <button
                    type="button"
                    onClick={() => setStockFilter('out')}
                    className="px-2.5 py-1 rounded bg-light-surface border border-light-outline-variant font-label text-label-sm text-light-error cursor-pointer"
                  >
                    View out of stock
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden">
            <div className="p-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
                <div className="relative flex items-center w-full sm:w-72">
                  <span
                    className="material-symbols-outlined text-title-md text-light-outline absolute left-3 pointer-events-none"
                    aria-hidden="true"
                  >
                    search
                  </span>
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search product, brand, or SKU..."
                    className="w-full rounded border border-light-outline-variant bg-light-surface pl-9 pr-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </div>
                <div className="inline-flex rounded border border-light-outline-variant bg-light-surface-container-low p-0.5">
                  {(
                    [
                      { id: 'all', label: `All (${stockCounts.all})` },
                      { id: 'low', label: `Low (${stockCounts.low})` },
                      { id: 'out', label: `Out (${stockCounts.out})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStockFilter(f.id)}
                      className={`px-2.5 py-1 rounded font-label text-label-sm tabular-nums cursor-pointer ${
                        stockFilter === f.id
                          ? 'bg-light-primary text-light-on-primary'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
              <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                {shopProducts.length} shown · Stock 0 auto-marks Out
              </span>
            </div>

            {shopProducts.length === 0 ? (
              <div className="p-10 text-center flex flex-col items-center gap-3">
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {search
                    ? 'No catalog items match your search.'
                    : 'No products or services have been added to this shop yet.'}
                </p>
                <button
                  type="button"
                  disabled={!search && !canManageActiveShop}
                  onClick={() => (search ? setSearch('') : openModal())}
                  className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                >
                  {search ? 'Clear search' : 'Add your first item'}
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th
                        scope="col"
                        className="px-5 py-3 font-label text-label-md text-light-on-surface-variant"
                      >
                        Product &amp; Brand
                      </th>
                      <th
                        scope="col"
                        className="px-5 py-3 font-label text-label-md text-light-on-surface-variant"
                      >
                        Price / Unit
                      </th>
                      <th
                        scope="col"
                        className="px-5 py-3 font-label text-label-md text-light-on-surface-variant"
                      >
                        Stock Qty
                      </th>
                      <th
                        scope="col"
                        className="px-5 py-3 font-label text-label-md text-light-on-surface-variant"
                      >
                        Availability
                      </th>
                      <th
                        scope="col"
                        className="px-5 py-3 font-label text-label-md text-light-on-surface-variant text-right"
                      >
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {shopProducts.map((item) => {
                      const stockVal = item.stockQty ?? 0;
                      const isZero = stockVal <= 0 || item.availability === 'Out of stock';
                      return (
                        <tr key={item.id} className="hover:bg-light-surface-container-low">
                          <td className="px-5 py-4">
                            <div className="flex items-center gap-3">
                              <ResilientImage
                                src={item.imageUrl || ''}
                                alt={item.name}
                                fallbackIcon="inventory_2"
                                className="w-11 h-11 rounded object-cover border border-light-outline-variant shrink-0"
                              />
                              <div>
                                <p className="font-title text-title-sm text-light-on-surface">
                                  {item.name}
                                </p>
                                <p className="font-body text-body-sm text-light-on-surface-variant">
                                  {[item.brand, item.category, item.sku ? `SKU ${item.sku}` : '']
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-4 font-body text-body-md text-light-on-surface tabular-nums whitespace-nowrap">
                            <span className="font-title text-title-sm">{item.price}</span>
                            {item.unit && (
                              <span className="text-body-sm text-light-on-surface-variant">
                                {' '}
                                / {item.unit}
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-4 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <div className="inline-flex items-center gap-1 border border-light-outline-variant rounded px-1.5 py-1 bg-light-surface">
                                <button
                                  type="button"
                                  disabled={!canManageActiveShop || stockBusyId === item.id || stockVal <= 0}
                                  onClick={() => handleQuickStockChange(item, stockVal - 1)}
                                  aria-label={`Decrease stock for ${item.name}`}
                                  className="w-7 h-7 rounded hover:bg-light-surface-container text-light-on-surface font-label disabled:opacity-40 cursor-pointer"
                                >
                                  -
                                </button>
                                <span
                                  className={`min-w-8 text-center font-mono text-mono-sm tabular-nums ${
                                    isZero
                                      ? 'text-light-error font-semibold'
                                      : stockVal <= 5
                                      ? 'text-warning font-semibold'
                                      : 'text-light-on-surface'
                                  }`}
                                >
                                  {stockVal}
                                </span>
                                <button
                                  type="button"
                                  disabled={!canManageActiveShop || stockBusyId === item.id}
                                  onClick={() => handleQuickStockChange(item, stockVal + 1)}
                                  aria-label={`Increase stock for ${item.name}`}
                                  className="w-7 h-7 rounded hover:bg-light-surface-container text-light-on-surface font-label disabled:opacity-40 cursor-pointer"
                                >
                                  +
                                </button>
                              </div>
                              {!isZero && (
                                <button
                                  type="button"
                                  disabled={!canManageActiveShop || stockBusyId === item.id}
                                  onClick={() => handleQuickStockChange(item, 0)}
                                  title="Mark out of stock"
                                  className="px-2 py-1 rounded border border-light-outline-variant text-light-error hover:bg-light-error-container/40 font-label text-label-sm disabled:opacity-40 cursor-pointer"
                                >
                                  Out
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-5 py-4 whitespace-nowrap">
                            <span
                              className={`font-label text-label-md ${
                                isZero
                                  ? 'text-light-error'
                                  : item.availability === 'Enquiry only'
                                  ? 'text-warning'
                                  : 'text-light-secondary'
                              }`}
                            >
                              {isZero ? 'Out of stock' : item.availability}
                            </span>
                          </td>
                          <td className="px-5 py-4 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              disabled={!canManageActiveShop}
                              onClick={() => openModal(item)}
                              className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md text-light-primary hover:bg-light-surface-container-low disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={!canManageActiveShop}
                              onClick={() => handleDelete(item.id)}
                              className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md text-light-error hover:bg-light-error-container/40 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <VendorBundlesAndVariantsPanel shopId={activeShop.id} products={activeShop.products || []} />
        </main>
      )}

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-xl bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2
                id="product-modal-title"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                {editingId ? 'Edit product or service' : 'Add product or service'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {error && (
              <div className="mb-3 px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
                {error}
              </div>
            )}

            <form onSubmit={handleSave} className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Product name *
                  </span>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Organic Raw Honey"
                    className="rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Brand (searchable)
                  </span>
                  <input
                    type="text"
                    value={formBrand}
                    onChange={(e) => setFormBrand(e.target.value)}
                    placeholder="e.g. ForestCraft"
                    className="rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md focus:border-light-primary focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Numeric price (₹) *
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={formPriceAmount}
                    onChange={(e) => {
                      setFormPriceAmount(e.target.value);
                      if (e.target.value.trim()) {
                        setFormPrice(`₹${e.target.value.trim()}`);
                      }
                    }}
                    placeholder="320"
                    className="rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md tabular-nums focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Display price *
                  </span>
                  <input
                    type="text"
                    required
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    placeholder="₹320"
                    className="rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Pack / Unit
                  </span>
                  <input
                    type="text"
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value)}
                    placeholder="500g / 1 kg / piece"
                    className="rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md focus:border-light-primary focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Stock quantity *
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={formStockQty}
                    onChange={(e) => {
                      setFormStockQty(e.target.value);
                      const n = Number(e.target.value);
                      if (Number.isFinite(n) && n <= 0) {
                        setFormAvailability('Out of stock');
                      } else if (Number.isFinite(n) && n > 0 && formAvailability === 'Out of stock') {
                        setFormAvailability('In stock');
                      }
                    }}
                    className="rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md tabular-nums focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Availability
                  </span>
                  <select
                    value={formAvailability}
                    onChange={(e) =>
                      setFormAvailability(
                        e.target.value as 'In stock' | 'Enquiry only' | 'Out of stock'
                      )
                    }
                    className="rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md focus:border-light-primary focus:outline-none"
                  >
                    <option value="In stock">In stock</option>
                    <option value="Enquiry only">Enquiry only</option>
                    <option value="Out of stock">Out of stock</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">SKU</span>
                  <input
                    type="text"
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    placeholder="HON-500"
                    className="rounded border border-light-outline-variant px-3.5 py-2 font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">Category</span>
                <input
                  type="text"
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value)}
                  placeholder="Groceries & Fresh Produce"
                  className="rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md focus:border-light-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">
                  Short description
                </span>
                <textarea
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Describe details, sizing, or freshness..."
                  className="rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md focus:border-light-primary focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">
                    Upload photo
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    disabled={uploadingImg}
                    onChange={handleUploadProductImage}
                    className="rounded border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">
                    Or image URL
                  </span>
                  <input
                    type="url"
                    value={formImageUrl}
                    onChange={(e) => setFormImageUrl(e.target.value)}
                    placeholder="https://..."
                    className="rounded border border-light-outline-variant px-3 py-1.5 font-body text-body-sm"
                  />
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingImg}
                  className="px-5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk CSV Product Import Modal */}
      {csvModalOpen && activeShop && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="csv-import-title"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-3xl bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg my-8 max-h-[90vh] flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="csv-import-title" className="font-headline text-headline-sm text-light-on-surface">
                  Bulk CSV product import
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Upload a .csv file to add multiple products to {activeShop.name} in one go.
                </p>
              </div>
              <button
                type="button"
                disabled={importingCsv}
                onClick={() => setCsvModalOpen(false)}
                aria-label="Close CSV import modal"
                className="p-1.5 rounded text-light-outline hover:text-light-on-surface cursor-pointer disabled:opacity-40"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer">
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  upload_file
                </span>
                <span>{csvFileName ? 'Choose another CSV' : 'Select CSV file'}</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  disabled={importingCsv}
                  onChange={handleCsvFileChange}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={handleDownloadSampleCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-primary hover:bg-light-surface-container-low cursor-pointer"
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  download
                </span>
                <span>Sample CSV</span>
              </button>
              {activeShop.products.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportCatalogCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    table_view
                  </span>
                  <span>Export current catalog</span>
                </button>
              )}
              {csvFileName && (
                <span className="font-mono text-[12px] text-light-on-surface-variant truncate">
                  {csvFileName}
                </span>
              )}
            </div>

            {csvHeaderError && (
              <p className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
                {csvHeaderError}
              </p>
            )}

            {importingCsv && (
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between font-label text-label-sm text-light-on-surface tabular-nums">
                  <span>Importing products...</span>
                  <span>
                    {csvProgress.done} / {csvProgress.total}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-light-outline-variant overflow-hidden">
                  <div
                    className="h-full bg-light-secondary transition-all duration-150"
                    style={{
                      width: `${Math.round(
                        (csvProgress.done / Math.max(1, csvProgress.total)) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {csvSummary && (
              <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-3.5 flex flex-col gap-1.5 text-body-sm">
                <p className="font-title text-title-sm text-light-secondary">
                  Imported {csvSummary.succeeded} product{csvSummary.succeeded === 1 ? '' : 's'} successfully.
                </p>
                {csvSummary.failed.length > 0 && (
                  <div className="text-light-error flex flex-col gap-1">
                    <p className="font-label text-label-sm">
                      {csvSummary.failed.length} row(s) failed:
                    </p>
                    <ul className="list-disc pl-5 text-[12px]">
                      {csvSummary.failed.slice(0, 8).map((msg, idx) => (
                        <li key={idx}>{msg}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {csvRows.length > 0 && (
              <div className="border border-light-outline-variant rounded-md overflow-auto max-h-64">
                <table className="w-full text-left border-collapse text-body-sm">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant sticky top-0">
                    <tr className="font-label text-[11px] text-light-on-surface-variant">
                      <th className="px-3 py-2">Row</th>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Price</th>
                      <th className="px-3 py-2">Stock</th>
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant tabular-nums">
                    {csvRows.map((row) => (
                      <tr key={row.rowNumber} className={row.error ? 'bg-light-error-container/25' : ''}>
                        <td className="px-3 py-1.5 text-light-outline">{row.rowNumber}</td>
                        <td className="px-3 py-1.5 font-medium text-light-on-surface">
                          {row.name || '—'}
                        </td>
                        <td className="px-3 py-1.5">{row.price || '—'}</td>
                        <td className="px-3 py-1.5">{row.stockQty}</td>
                        <td className="px-3 py-1.5 truncate max-w-[140px]">{row.category}</td>
                        <td className="px-3 py-1.5">
                          {row.error ? (
                            <span className="text-light-error font-label text-[11px]">{row.error}</span>
                          ) : (
                            <span className="text-light-secondary font-label text-[11px]">Ready</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-light-outline-variant">
              <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                {csvRows.length > 0
                  ? `${csvRows.filter((r) => !r.error).length} valid · ${csvRows.filter((r) => r.error).length} skipped`
                  : 'Required columns: name, price (or priceAmount)'}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={importingCsv}
                  onClick={() => setCsvModalOpen(false)}
                  className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface cursor-pointer disabled:opacity-40"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={importingCsv || csvRows.filter((r) => !r.error).length === 0}
                  onClick={handleStartCsvImport}
                  className="px-5 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  {importingCsv
                    ? `Importing (${csvProgress.done}/${csvProgress.total})...`
                    : `Import ${csvRows.filter((r) => !r.error).length} products`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </VendorSidebarLayout>
  );
};
