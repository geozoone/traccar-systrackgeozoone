import React, { Fragment, useCallback, useState, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import * as XLSX from 'xlsx';
import {
    IconButton, Table, TableBody, TableCell, TableHead, TableRow, Chip, Box, Typography,
    FormControl, InputLabel, Select, MenuItem,
} from '@mui/material';
import GpsFixedIcon from '@mui/icons-material/GpsFixed';
import LocationSearchingIcon from '@mui/icons-material/LocationSearching';
import ReportFilter from './components/ReportFilter';
import { useTranslation } from '../common/components/LocalizationProvider';
import PageLayout from '../common/components/PageLayout';
import ReportsMenu from './components/ReportsMenu';
import PositionValue from '../common/components/PositionValue';
import { getCachedAddress } from '../common/components/AddressValue';
import ColumnSelect from './components/ColumnSelect';
import usePositionAttributes from '../common/attributes/usePositionAttributes';
import { useCatch } from '../reactHelper';
import MapView, { map } from '../map/core/MapView';
import MapRoutePath from '../map/MapRoutePath';
import MapRoutePoints from '../map/MapRoutePoints';
import MapPositions from '../map/MapPositions';
import useReportStyles from './common/useReportStyles';
import TableShimmer from '../common/components/TableShimmer';
import MapCamera from '../map/MapCamera';
import MapGeofence from '../map/MapGeofence';
import scheduleReport from './common/scheduleReport';
import { haversineDistance, identifyRouteKeyframes, resolveKeyframeAddresses } from './common/routeKeyframeUtil';

const RouteReportPage = () => {
    const navigate = useNavigate();
    const classes = useReportStyles();
    const t = useTranslation();

    const positionAttributes = usePositionAttributes(t);

    const devices = useSelector((state) => state.devices.items);

    const [available, setAvailable] = useState([]);
    const [columns, setColumns] = useState(['fixTime', 'latitude', 'longitude', 'speed', 'address']);
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(false);
    const [selectedItem, setSelectedItem] = useState(null);
    const [keyframeMap, setKeyframeMap] = useState(new Map());
    const [streetMode, setStreetMode] = useState('city_2km');
    const [resolvingAddresses, setResolvingAddresses] = useState(false);
    const [exporting, setExporting] = useState(false);

    const itemsRef = useRef([]);
    const keyframeMapRef = useRef(new Map());
    const resolvingPromiseRef = useRef(null);

    useEffect(() => {
        itemsRef.current = items;
    }, [items]);

    useEffect(() => {
        keyframeMapRef.current = keyframeMap;
    }, [keyframeMap]);

    const getKeyframeOptions = useCallback((mode) => {
        switch (mode) {
            case 'city_1km':
                return { milestoneStepMeters: 1000, detectTurns: true };
            case 'highway_25km':
                return { milestoneStepMeters: 25000, detectTurns: false };
            case 'visible_all':
                return { milestoneStepMeters: 1000, detectTurns: true, resolveAllLimit: 60 };
            case 'city_2km':
            default:
                return { milestoneStepMeters: 2000, detectTurns: true };
        }
    }, []);

    const applyKeyframes = useCallback((targetItems, mode) => {
        if (!targetItems || !targetItems.length) {
            setKeyframeMap(new Map());
            keyframeMapRef.current = new Map();
            resolvingPromiseRef.current = null;
            setResolvingAddresses(false);
            return;
        }
        const { keyframes, keyframeMap: kfMap } = identifyRouteKeyframes(targetItems, getKeyframeOptions(mode));
        setKeyframeMap(kfMap);
        keyframeMapRef.current = kfMap;

        const pendingKeyframes = keyframes.filter((kf) => !kf.position?.address);
        if (!pendingKeyframes.length) {
            resolvingPromiseRef.current = null;
            setResolvingAddresses(false);
            return;
        }

        setResolvingAddresses(true);
        const promise = resolveKeyframeAddresses(
            pendingKeyframes,
            (posId, resolvedAddr) => {
                setItems((prevItems) => {
                    const next = prevItems.map((it) => (it.id === posId ? { ...it, address: resolvedAddr } : it));
                    itemsRef.current = next;
                    return next;
                });
            },
            (batchMap) => {
                setItems((prevItems) => {
                    const next = prevItems.map((it) => (batchMap.has(it.id) ? { ...it, address: batchMap.get(it.id) } : it));
                    itemsRef.current = next;
                    return next;
                });
            },
        ).finally(() => {
            if (resolvingPromiseRef.current === promise) {
                resolvingPromiseRef.current = null;
                setResolvingAddresses(false);
            }
        });
        resolvingPromiseRef.current = promise;
    }, [getKeyframeOptions]);

    // Modo de visualización: 'split' (dividido 50/50), 'map' (mapa completo 100%), 'table' (solo tabla)
    const [viewMode, setViewMode] = useState('split');

    // Reajustar el canvas del mapa al cambiar entre modos para evitar márgenes vacíos
    useEffect(() => {
        if (items.length > 0) {
            const timer = setTimeout(() => {
                try {
                    map.resize();
                } catch (e) {}
            }, 120);
            return () => clearTimeout(timer);
        }
    }, [viewMode, items.length]);

    const onMapPointClick = useCallback((positionId) => {
        setSelectedItem(items.find((it) => it.id === positionId));
    }, [items, setSelectedItem]);

    const formatExportValue = useCallback((item, key) => {
        let raw = item.hasOwnProperty(key) ? item[key] : item.attributes?.[key];
        if ((raw === null || raw === undefined || raw === '') && key === 'address') {
            raw = getCachedAddress(item.latitude, item.longitude);
        }
        if (raw === null || raw === undefined) {
            if (key === 'address' && item.latitude != null && item.longitude != null) {
                return `${Number(item.latitude).toFixed(6)}, ${Number(item.longitude).toFixed(6)}`;
            }
            return '';
        }
        if (key === 'fixTime' || key === 'deviceTime' || key === 'serverTime') {
            return dayjs(raw).format('YYYY-MM-DD HH:mm:ss');
        }
        if (key === 'speed') {
            return `${(Number(raw) * 1.852).toFixed(1)} km/h`;
        }
        if (key === 'totalDistance') {
            return `${(Number(raw) / 1000).toFixed(2)} km`;
        }
        if (key === 'altitude') {
            return `${Math.round(Number(raw))} m`;
        }
        if (typeof raw === 'boolean') {
            return raw ? 'Sí' : 'No';
        }
        if (typeof raw === 'object') {
            return JSON.stringify(raw);
        }
        return raw;
    }, []);

    const exportItemsToExcel = useCallback((rowsToExport, kfMap) => {
        try {
            if (!rowsToExport || !rowsToExport.length) {
                throw new Error('No hay registros de ruta para exportar.');
            }
            const activeCols = columns && columns.length ? columns : ['fixTime', 'latitude', 'longitude', 'speed', 'address'];
            // Heredar dirección del punto anterior resuelto si está a <= 100 metros (misma cuadra / estacionado)
            const lastResolvedByDevice = new Map();
            const data = rowsToExport.slice(0, 10000).map((item) => {
                let effectiveAddress = item.address || getCachedAddress(item.latitude, item.longitude) || '';
                if (effectiveAddress) {
                    lastResolvedByDevice.set(item.deviceId, {
                        address: effectiveAddress,
                        lat: item.latitude,
                        lon: item.longitude,
                    });
                } else {
                    const prevResolved = lastResolvedByDevice.get(item.deviceId);
                    if (
                        prevResolved
                        && item.latitude != null
                        && item.longitude != null
                        && haversineDistance(prevResolved.lat, prevResolved.lon, item.latitude, item.longitude) <= 100
                    ) {
                        effectiveAddress = prevResolved.address;
                    }
                }
                const itemForExport = effectiveAddress ? { ...item, address: effectiveAddress } : item;

                const row = {
                    Vehículo: devices[item.deviceId]?.name || item.deviceId,
                    Hito: kfMap.get(item.id)?.label || '',
                };
                activeCols.forEach((key) => {
                    const header = positionAttributes[key]?.name || key;
                    let val = formatExportValue(itemForExport, key);
                    if (typeof val === 'string' && val.length > 32000) {
                        val = `${val.slice(0, 32000)}...`;
                    }
                    row[header] = val;
                });
                return row;
            });
            const ws = XLSX.utils.json_to_sheet(data);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Reporte de Ruta');
            const outBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
            const blob = new Blob([outBuffer], {
                type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `reporte_ruta_${dayjs().format('YYYY-MM-DD_HH-mm')}.xlsx`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (err) {
            console.error('[RouteReportPage] Error exportando Excel:', err);
            throw err;
        }
    }, [columns, devices, formatExportValue, positionAttributes]);

    const handleExportCurrent = useCallback(async () => {
        if (exporting) return;
        setExporting(true);
        try {
            if (resolvingPromiseRef.current) {
                await resolvingPromiseRef.current;
            }
            exportItemsToExcel(itemsRef.current, keyframeMapRef.current);
        } finally {
            setExporting(false);
        }
    }, [exporting, exportItemsToExcel]);

    const handleSubmit = useCatch(async ({ deviceIds, from, to, type }) => {
        const query = new URLSearchParams({ from, to });
        deviceIds.forEach((deviceId) => query.append('deviceId', deviceId));
        if (type === 'export') {
            if (itemsRef.current.length > 0) {
                await handleExportCurrent();
                return;
            }
            setLoading(true);
            try {
                const response = await fetch(`/api/reports/route?${query.toString()}`, {
                    headers: { Accept: 'application/json' },
                });
                if (!response.ok) throw Error(await response.text());
                const rawItems = await response.json();
                const { keyframes, keyframeMap: kfMap } = identifyRouteKeyframes(rawItems, getKeyframeOptions(streetMode));
                const resolvedMap = await resolveKeyframeAddresses(keyframes);
                const enriched = rawItems.map((it) => (resolvedMap.has(it.id) ? { ...it, address: resolvedMap.get(it.id) } : it));
                exportItemsToExcel(enriched, kfMap);
            } finally {
                setLoading(false);
            }
        } else if (type === 'mail') {
            const response = await fetch(`/api/reports/route/mail?${query.toString()}`);
            if (!response.ok) {
                throw Error(await response.text());
            }
        } else {
            setLoading(true);
            try {
                const response = await fetch(`/api/reports/route?${query.toString()}`, {
                    headers: { Accept: 'application/json' },
                });
                if (response.ok) {
                    const rawItems = await response.json();

                    // Construir columnas disponibles dinámicamente para ColumnSelect
                    const keySet = new Set();
                    const ignoreKeys = new Set(['id', 'deviceId', 'protocol', 'outdated', 'network', 'geofenceIds', 'attributes']);
                    rawItems.slice(0, 100).forEach((item) => {
                        Object.keys(item).forEach((k) => {
                            if (!ignoreKeys.has(k)) keySet.add(k);
                        });
                        if (item.attributes) {
                            Object.keys(item.attributes).forEach((k) => keySet.add(k));
                        }
                    });
                    const mappedAvailable = Array.from(keySet).map((key) => [
                        key,
                        positionAttributes[key]?.name || key,
                    ]);
                    setAvailable(mappedAvailable);

                    setItems(rawItems);
                    applyKeyframes(rawItems, streetMode);
                } else {
                    throw Error(await response.text());
                }
            } finally {
                setLoading(false);
            }
        }
    });

    const handleSchedule = useCatch(async (deviceIds, groupIds, report) => {
        report.type = 'route';
        const error = await scheduleReport(deviceIds, groupIds, report);
        if (error) {
            throw Error(error);
        } else {
            navigate('/reports/scheduled');
        }
    });

    return (
        <PageLayout menu={<ReportsMenu />} breadcrumbs={['reportTitle', 'reportRoute']}>
            <div className={classes.container}>
                {Boolean(items.length) && (
                    <div
                        className={classes.containerMap}
                        style={{
                            position: 'relative',
                            transition: 'all 0.25s ease',
                            ...(viewMode === 'map' ? { height: '100%', flex: 1, flexBasis: '100%' } : {}),
                            ...(viewMode === 'split' ? { height: '50%', flexBasis: '50%', flexShrink: 0 } : {}),
                            ...(viewMode === 'table' ? { display: 'none' } : {}),
                        }}
                    >
                        {/* Selector Flotante de Modos de Vista */}
                        <div
                            style={{
                                position: 'absolute',
                                top: 10,
                                right: 10,
                                zIndex: 10,
                                display: 'flex',
                                backgroundColor: 'rgba(15, 23, 42, 0.90)',
                                backdropFilter: 'blur(8px)',
                                padding: '4px',
                                borderRadius: '8px',
                                boxShadow: '0 4px 18px rgba(0,0,0,0.25)',
                                gap: '4px',
                                border: '1px solid rgba(255,255,255,0.15)',
                            }}
                        >
                            <button
                                type="button"
                                onClick={() => setViewMode('map')}
                                style={{
                                    background: viewMode === 'map' ? '#0284c7' : 'transparent',
                                    color: '#ffffff',
                                    border: 'none',
                                    padding: '5px 10px',
                                    borderRadius: '5px',
                                    cursor: 'pointer',
                                    fontSize: '11.5px',
                                    fontWeight: 600,
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                }}
                                title="Ver el mapa completo al 100% (minimiza la tabla inferior)"
                            >
                                🗖 Mapa Completo
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode('split')}
                                style={{
                                    background: viewMode === 'split' ? '#0284c7' : 'transparent',
                                    color: '#ffffff',
                                    border: 'none',
                                    padding: '5px 10px',
                                    borderRadius: '5px',
                                    cursor: 'pointer',
                                    fontSize: '11.5px',
                                    fontWeight: 600,
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                }}
                                title="Dividir vista: mapa arriba y tabla de posiciones abajo"
                            >
                                ◫ Dividido
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode('table')}
                                style={{
                                    background: viewMode === 'table' ? '#0284c7' : 'transparent',
                                    color: '#ffffff',
                                    border: 'none',
                                    padding: '5px 10px',
                                    borderRadius: '5px',
                                    cursor: 'pointer',
                                    fontSize: '11.5px',
                                    fontWeight: 600,
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                }}
                                title="Ver solo la tabla de coordenadas"
                            >
                                📄 Solo Tabla
                            </button>
                        </div>

                        {/* Botón flotante para restaurar tabla cuando se está en modo Mapa Completo */}
                        {viewMode === 'map' && (
                            <button
                                type="button"
                                onClick={() => setViewMode('split')}
                                style={{
                                    position: 'absolute',
                                    bottom: 16,
                                    left: '50%',
                                    transform: 'translateX(-50%)',
                                    zIndex: 10,
                                    backgroundColor: '#0f172a',
                                    color: '#ffffff',
                                    border: '1px solid rgba(255,255,255,0.2)',
                                    padding: '8px 18px',
                                    borderRadius: '9999px',
                                    boxShadow: '0 6px 20px rgba(0,0,0,0.3)',
                                    cursor: 'pointer',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                }}
                            >
                                <span>📊</span>
                                <span>Restaurar Tabla y Filtros ▼</span>
                            </button>
                        )}

                        <MapView>
                            <MapGeofence />
                            {[...new Set(items.map((it) => it.deviceId))].map((deviceId) => {
                                const positions = items
                                    .filter((position) => position.deviceId === deviceId)
                                    .map((p) => {
                                        const kf = keyframeMap.get(p.id);
                                        return kf ? { ...p, keyframeType: kf.type, keyframeLabel: kf.label } : p;
                                    });
                                return (
                                    <Fragment key={deviceId}>
                                        <MapRoutePath positions={positions} />
                                        <MapRoutePoints positions={positions} onClick={onMapPointClick} />
                                    </Fragment>
                                );
                            })}
                            {selectedItem && (
                                <MapPositions positions={[selectedItem]} titleField="fixTime" />
                            )}
                        </MapView>
                        <MapCamera positions={items} />
                    </div>
                )}
                <div
                    className={classes.containerMain}
                    style={{
                        transition: 'all 0.25s ease',
                        ...(viewMode === 'map' ? { display: 'none' } : {}),
                        ...(viewMode === 'split' ? { flex: 1, overflow: 'auto' } : {}),
                        ...(viewMode === 'table' ? { height: '100%', flex: 1, overflow: 'auto' } : {}),
                    }}
                >
                    {/* Botón para regresar a mapa cuando se está en modo 'Solo Tabla' */}
                    {viewMode === 'table' && Boolean(items.length) && (
                        <div style={{ padding: '8px 16px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end' }}>
                            <button
                                type="button"
                                onClick={() => setViewMode('split')}
                                style={{
                                    background: '#0284c7',
                                    color: '#fff',
                                    border: 'none',
                                    padding: '6px 14px',
                                    borderRadius: '6px',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                }}
                            >
                                🗺️ Ver Mapa y Ruta (◫ Dividido)
                            </button>
                        </div>
                    )}
                    <div className={classes.header}>
                        <ReportFilter handleSubmit={handleSubmit} handleSchedule={handleSchedule} multiDevice>
                            <ColumnSelect
                                columns={columns}
                                setColumns={setColumns}
                                columnsArray={available}
                                rawValues
                                disabled={!items.length}
                            />
                            <div className={classes.filterItem}>
                                <FormControl fullWidth>
                                    <InputLabel>Calles en Ruta</InputLabel>
                                    <Select
                                        label="Calles en Ruta"
                                        value={streetMode}
                                        onChange={(e) => {
                                            const nextMode = e.target.value;
                                            setStreetMode(nextMode);
                                            if (items.length > 0) {
                                                applyKeyframes(items, nextMode);
                                            }
                                        }}
                                    >
                                        <MenuItem value="city_2km">Ciudad (Giros + 2 km)</MenuItem>
                                        <MenuItem value="city_1km">Detallado (Giros + 1 km)</MenuItem>
                                        <MenuItem value="highway_25km">Carretera (Cada 25 km)</MenuItem>
                                        <MenuItem value="visible_all">Todas visibles (Auto 60)</MenuItem>
                                    </Select>
                                </FormControl>
                            </div>
                            {Boolean(items.length) && (
                                <div className={classes.filterItem} style={{ display: 'flex', alignItems: 'center' }}>
                                    <button
                                        type="button"
                                        disabled={exporting}
                                        onClick={handleExportCurrent}
                                        style={{
                                            background: exporting ? '#0284c7' : (resolvingAddresses ? '#d97706' : '#16a34a'),
                                            color: '#fff',
                                            border: 'none',
                                            padding: '10px 16px',
                                            borderRadius: '6px',
                                            fontSize: '13px',
                                            fontWeight: 700,
                                            cursor: exporting ? 'wait' : 'pointer',
                                            width: '100%',
                                        }}
                                    >
                                        {exporting
                                            ? '⏳ Preparando Excel (calles)...'
                                            : (resolvingAddresses
                                                ? `⏳ Resolviendo calles... (Exportar ${items.length})`
                                                : `📥 Exportar Excel (${items.length})`)}
                                    </button>
                                </div>
                            )}
                        </ReportFilter>
                    </div>
                    <Table>
                        <TableHead>
                            <TableRow>
                                <TableCell className={classes.columnAction} />
                                <TableCell>{t('sharedDevice')}</TableCell>
                                {columns.map((key) => (<TableCell key={key}>{positionAttributes[key]?.name || key}</TableCell>))}
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {!loading ? items.slice(0, 4000).map((item) => (
                                <TableRow key={item.id}>
                                    <TableCell className={classes.columnAction} padding="none">
                                        {selectedItem === item ? (
                                            <IconButton size="small" onClick={() => setSelectedItem(null)}>
                                                <GpsFixedIcon fontSize="small" />
                                            </IconButton>
                                        ) : (
                                            <IconButton size="small" onClick={() => setSelectedItem(item)}>
                                                <LocationSearchingIcon fontSize="small" />
                                            </IconButton>
                                        )}
                                    </TableCell>
                                    <TableCell>{devices[item.deviceId].name}</TableCell>
                                    {columns.map((key) => {
                                        if (key === 'address' && keyframeMap.has(item.id)) {
                                            const kf = keyframeMap.get(item.id);
                                            const badgeBg =
                                                kf.type === 'START' ? '#ecfdf5' :
                                                kf.type === 'END' ? '#f3e8ff' :
                                                kf.type === 'STOP' ? '#fef2f2' :
                                                kf.type === 'TURN' ? '#e0f2fe' : '#eff6ff';
                                            const badgeColor =
                                                kf.type === 'START' ? '#047857' :
                                                kf.type === 'END' ? '#6b21a8' :
                                                kf.type === 'STOP' ? '#b91c1c' :
                                                kf.type === 'TURN' ? '#0369a1' : '#1d4ed8';

                                            return (
                                                <TableCell key={key}>
                                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
                                                        <Chip
                                                            size="small"
                                                            label={kf.label}
                                                            sx={{
                                                                height: 22,
                                                                fontSize: '0.68rem',
                                                                fontWeight: 700,
                                                                backgroundColor: badgeBg,
                                                                color: badgeColor,
                                                                border: `1px solid ${badgeColor}33`,
                                                            }}
                                                        />
                                                        {item.address ? (
                                                            <Typography variant="body2" sx={{ fontSize: '0.82rem', fontWeight: 600, color: '#1e293b' }}>
                                                                {item.address}
                                                            </Typography>
                                                        ) : (
                                                            <Typography variant="caption" sx={{ fontSize: '0.75rem', color: '#64748b', fontStyle: 'italic' }}>
                                                                ⏳ Resolviendo dirección...
                                                            </Typography>
                                                        )}
                                                    </Box>
                                                </TableCell>
                                            );
                                        }

                                        return (
                                            <TableCell key={key}>
                                                <PositionValue
                                                    position={item}
                                                    property={item.hasOwnProperty(key) ? key : null}
                                                    attribute={item.hasOwnProperty(key) ? null : key}
                                                />
                                            </TableCell>
                                        );
                                    })}
                                </TableRow>
                            )) : (<TableShimmer columns={columns.length + 2} startAction />)}
                        </TableBody>
                    </Table>
                </div>
            </div>
        </PageLayout>
    );
};

export default RouteReportPage;
