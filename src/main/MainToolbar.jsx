import React, { useState, useRef, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import {
    Toolbar, IconButton, OutlinedInput, InputAdornment, Popover, FormControl, InputLabel, Select, MenuItem, FormGroup, FormControlLabel, Checkbox, Badge, ListItemButton, ListItemText, Tooltip, Button,
} from '@mui/material';
import { makeStyles, useTheme } from '@mui/styles';
import MapIcon from '@mui/icons-material/Map';
import ViewListIcon from '@mui/icons-material/ViewList';
import AddIcon from '@mui/icons-material/Add';
import TuneIcon from '@mui/icons-material/Tune';
import ClearIcon from '@mui/icons-material/Clear';
import { useTranslation } from '../common/components/LocalizationProvider';
import { useDeviceReadonly, useCliente, useAdministrator, useRevenda } from '../common/util/permissions';
import DeviceRow from './DeviceRow';
import { useEffectAsync } from '../reactHelper';

import AddCircleIcon from '@mui/icons-material/AddCircle';
import AccountCircleIcon from '@mui/icons-material/AccountCircle';
import ListIcon from '@mui/icons-material/List';
import SpeedIcon from '@mui/icons-material/Speed';

const useStyles = makeStyles((theme) => ({
    toolbar: {
        display: 'flex',
        gap: theme.spacing(1),
    },
    filterPanel: {
        display: 'flex',
        flexDirection: 'column',
        padding: theme.spacing(2),
        gap: theme.spacing(2),
        width: theme.dimensions.drawerWidthTablet,
    },
    iforme: {
        // background: "#000000",
        borderRadius: "0",
        margin: "2px 0",
        border: "1px solid #000000",
        fontSize: "14px",
        padding: "8px 12px",
        width: '50px'
    }
}));

const MainToolbar = ({
    filteredDevices,
    devicesOpen,
    setDevicesOpen,
    keyword,
    setKeyword,
    filter,
    setFilter,
    filterSort,
    setFilterSort,
    filterMap,
    setFilterMap,
}) => {
    const classes = useStyles();
    const theme = useTheme();
    const navigate = useNavigate();
    const t = useTranslation();

    const deviceReadonly = useDeviceReadonly();
    const cliente = useCliente();
    const admin = useAdministrator();
    const revenda = useRevenda();

    const groups = useSelector((state) => state.groups.items);
    const devices = useSelector((state) => state.devices.items);

    const toolbarRef = useRef();
    const inputRef = useRef();
    const [filterAnchorEl, setFilterAnchorEl] = useState(null);
    const [devicesAnchorEl, setDevicesAnchorEl] = useState(null);

    const statusCounts = useMemo(() => {
        const list = Object.values(devices);
        let online = 0;
        let offline = 0;
        let unknown = 0;
        for (let i = 0; i < list.length; i += 1) {
            const st = list[i].status;
            if (st === 'online') online += 1;
            else if (st === 'offline') offline += 1;
            else unknown += 1;
        }
        return { total: list.length, online, offline, unknown };
    }, [devices]);

    const sortedGroups = useMemo(
        () => Object.values(groups).sort((a, b) => (a.name || '').localeCompare(b.name || '')),
        [groups]
    );

    const hasActiveFilters = Boolean(
        keyword || filter.statuses.length > 0 || filter.groups.length > 0 || filterSort || filterMap
    );

    const handleResetFilters = () => {
        setKeyword('');
        setFilter({ statuses: [], groups: [] });
        setFilterSort('');
        setFilterMap(false);
    };

    const toggleQuickStatus = (targetStatus) => {
        if (!targetStatus) {
            setFilter({ ...filter, statuses: [] });
            return;
        }
        const isOnlyTarget = filter.statuses.length === 1 && filter.statuses[0] === targetStatus;
        setFilter({ ...filter, statuses: isOnlyTarget ? [] : [targetStatus] });
    };

    return (
        <Toolbar ref={toolbarRef} className={classes.toolbar}>
            <IconButton edge="start" onClick={() => setDevicesOpen(!devicesOpen)}>
                {devicesOpen ? <ListIcon /> : <ViewListIcon />}
            </IconButton>

            {!deviceReadonly && !cliente && (
                <Tooltip title={t('sharedAddDevice') || "Agregar Vehículo"}>
                    <IconButton edge="start" onClick={() => navigate('/settings/device')}>
                        <AddCircleIcon />
                    </IconButton>
                </Tooltip>
            )}

            {!cliente && (admin || revenda) && (
                <Tooltip title="Agregar Cliente">
                    <IconButton edge="start" onClick={() => navigate('/settings/cliente')}>
                        <AccountCircleIcon />
                    </IconButton>
                </Tooltip>
            )}

            <Tooltip title="Dashboard Ejecutivo de Flota">
                <IconButton edge="start" onClick={() => navigate('/dashboard')} color="primary">
                    <SpeedIcon />
                </IconButton>
            </Tooltip>

            <OutlinedInput
                ref={inputRef}
                placeholder={t('sharedSearchDevices')}
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onFocus={() => setDevicesAnchorEl(toolbarRef.current)}
                onBlur={() => setDevicesAnchorEl(null)}
                endAdornment={(
                    <InputAdornment position="end">
                        {keyword && (
                            <IconButton
                                size="small"
                                onClick={() => setKeyword('')}
                                title="Limpiar búsqueda"
                            >
                                <ClearIcon fontSize="small" />
                            </IconButton>
                        )}
                        <IconButton size="small" edge="end" onClick={() => setFilterAnchorEl(inputRef.current)}>
                            <Badge color="info" variant="dot" invisible={!filter.statuses.length && !filter.groups.length}>
                                <TuneIcon fontSize="small" />
                            </Badge>
                        </IconButton>
                    </InputAdornment>
                )}
                size="small"
                fullWidth
            />
            <Popover
                open={!!devicesAnchorEl && !devicesOpen}
                anchorEl={devicesAnchorEl}
                onClose={() => setDevicesAnchorEl(null)}
                anchorOrigin={{
                    vertical: 'bottom',
                    horizontal: Number(theme.spacing(2).slice(0, -2)),
                }}
                marginThreshold={0}
                PaperProps={{
                    style: { width: `calc(${toolbarRef.current?.clientWidth}px - ${theme.spacing(4)})` },
                }}
                elevation={1}
                disableAutoFocus
                disableEnforceFocus
            >
                {filteredDevices.slice(0, 3).map((_, index) => (
                    <DeviceRow key={filteredDevices[index].id} data={filteredDevices} index={index} />
                ))}
                {filteredDevices.length > 3 && (
                    <ListItemButton alignItems="center" onClick={() => setDevicesOpen(true)}>
                        <ListItemText
                            primary={t('notificationAlways')}
                            style={{ textAlign: 'center' }}
                        />
                    </ListItemButton>
                )}
            </Popover>
            <Popover
                open={!!filterAnchorEl}
                anchorEl={filterAnchorEl}
                onClose={() => setFilterAnchorEl(null)}
                anchorOrigin={{
                    vertical: 'bottom',
                    horizontal: 'left',
                }}
            >
                <div className={classes.filterPanel}>
                    <FormControl>
                        <InputLabel>{t('deviceStatus')}</InputLabel>
                        <Select
                            label={t('deviceStatus')}
                            value={filter.statuses}
                            onChange={(e) => setFilter({ ...filter, statuses: e.target.value })}
                            multiple
                        >
                            <MenuItem value="online">{`${t('deviceStatusOnline')} (${statusCounts.online})`}</MenuItem>
                            <MenuItem value="offline">{`${t('deviceStatusOffline')} (${statusCounts.offline})`}</MenuItem>
                            <MenuItem value="unknown">{`${t('deviceStatusUnknown')} (${statusCounts.unknown})`}</MenuItem>
                        </Select>
                    </FormControl>
                    <FormControl>
                        <InputLabel>{t('settingsGroups')}</InputLabel>
                        <Select
                            label={t('settingsGroups')}
                            value={filter.groups}
                            onChange={(e) => setFilter({ ...filter, groups: e.target.value })}
                            multiple
                        >
                            {sortedGroups.map((group) => (
                                <MenuItem key={group.id} value={group.id}>{group.name}</MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                    <FormControl>
                        <InputLabel>{t('sharedSortBy')}</InputLabel>
                        <Select
                            label={t('sharedSortBy')}
                            value={filterSort}
                            onChange={(e) => setFilterSort(e.target.value)}
                            displayEmpty
                        >
                            <MenuItem value="">{'\u00a0'}</MenuItem>
                            <MenuItem value="name">{t('sharedName')}</MenuItem>
                            <MenuItem value="lastUpdate">{t('deviceLastUpdate')}</MenuItem>
                        </Select>
                    </FormControl>
                    <FormGroup>
                        <FormControlLabel
                            control={<Checkbox checked={filterMap} onChange={(e) => setFilterMap(e.target.checked)} />}
                            label={t('sharedFilterMap')}
                        />
                    </FormGroup>
                    {hasActiveFilters && (
                        <Button
                            variant="outlined"
                            color="secondary"
                            size="small"
                            onClick={() => {
                                handleResetFilters();
                                setFilterAnchorEl(null);
                            }}
                            sx={{ textTransform: 'none', fontWeight: 700 }}
                        >
                            Limpiar filtros
                        </Button>
                    )}
                </div>
            </Popover>

            <Tooltip title="Filtrar solo En línea (1 clic)" arrow>
                <span
                    onClick={() => toggleQuickStatus('online')}
                    className={`${classes.iforme} border border-success text-success`}
                    style={{
                        cursor: 'pointer',
                        textAlign: 'center',
                        fontWeight: 700,
                        backgroundColor: filter.statuses.length === 1 && filter.statuses[0] === 'online' ? '#dcfce7' : 'transparent',
                    }}
                >
                    {statusCounts.online}
                </span>
            </Tooltip>

            <Tooltip title="Filtrar solo Fuera de línea (1 clic)" arrow>
                <span
                    onClick={() => toggleQuickStatus('offline')}
                    className={`${classes.iforme} border border-danger text-danger`}
                    style={{
                        cursor: 'pointer',
                        textAlign: 'center',
                        fontWeight: 700,
                        backgroundColor: filter.statuses.length === 1 && filter.statuses[0] === 'offline' ? '#fee2e2' : 'transparent',
                    }}
                >
                    {statusCounts.offline}
                </span>
            </Tooltip>

            <Tooltip title="Mostrar todos los vehículos (limpiar estado)" arrow>
                <span
                    onClick={() => toggleQuickStatus(null)}
                    className={`${classes.iforme} border border-primary text-primary`}
                    style={{
                        cursor: 'pointer',
                        textAlign: 'center',
                        fontWeight: 700,
                        backgroundColor: filter.statuses.length === 0 ? '#e0f2fe' : 'transparent',
                    }}
                >
                    {statusCounts.total}
                </span>
            </Tooltip>
        </Toolbar>
    );
};

export default MainToolbar;
