import { useEffect, useMemo, useDeferredValue } from 'react';
import { useSelector } from 'react-redux';
import { getDeviceClient, getDeviceClientPhone, useDeviceOwnersMap } from '../common/util/deviceIdentity';

export default (keyword, filter, filterSort, filterMap, positions, setFilteredDevices, setFilteredPositions) => {
  const groups = useSelector((state) => state.groups.items);
  const devices = useSelector((state) => state.devices.items);
  const ownersMap = useDeviceOwnersMap();

  // Evita trabar el input de búsqueda al escribir rápido en flotas grandes
  const deferredKeyword = useDeferredValue(keyword);

  // 1. Pre-calcular jerarquía de grupos e índice de búsqueda en minúsculas SOLO cuando cambian devices/groups/ownersMap
  const indexedDevices = useMemo(() => {
    const groupAncestorsCache = {};
    const getAncestors = (startGroupId) => {
      if (!startGroupId) return [];
      if (groupAncestorsCache[startGroupId]) return groupAncestorsCache[startGroupId];
      const chain = [];
      let gid = startGroupId;
      let guard = 0;
      while (gid && guard < 16) {
        chain.push(gid);
        gid = groups[gid]?.groupId || 0;
        guard += 1;
      }
      groupAncestorsCache[startGroupId] = chain;
      return chain;
    };

    return Object.values(devices).map((device) => {
      const clientName = getDeviceClient(device, groups, ownersMap);
      const clientPhone = getDeviceClientPhone(device, ownersMap);
      const searchText = [
        device.name,
        device.uniqueId,
        device.phone,
        device.model,
        device.contact,
        clientName,
        clientPhone,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      const lastUpdateMs = device.lastUpdate ? Date.parse(device.lastUpdate) || 0 : 0;

      return {
        device,
        groupChain: getAncestors(device.groupId),
        searchText,
        lastUpdateMs,
      };
    });
  }, [devices, groups, ownersMap]);

  // 2. Filtrar y ordenar la lista de dispositivos (DESACOPLADO de los pings WebSocket `positions`)
  const filteredDevicesList = useMemo(() => {
    const lowerCaseKeyword = (deferredKeyword || '').trim().toLowerCase();
    const hasStatuses = Boolean(filter.statuses && filter.statuses.length > 0);
    const hasGroups = Boolean(filter.groups && filter.groups.length > 0);
    const statusSet = hasStatuses ? new Set(filter.statuses) : null;
    const groupSet = hasGroups ? new Set(filter.groups) : null;

    const matched = [];
    for (let i = 0; i < indexedDevices.length; i += 1) {
      const entry = indexedDevices[i];
      if (statusSet && !statusSet.has(entry.device.status)) continue;
      if (groupSet && !entry.groupChain.some((id) => groupSet.has(id))) continue;
      if (lowerCaseKeyword && !entry.searchText.includes(lowerCaseKeyword)) continue;
      matched.push(entry);
    }

    if (filterSort === 'name') {
      matched.sort((a, b) => (a.device.name || '').localeCompare(b.device.name || ''));
    } else if (filterSort === 'lastUpdate') {
      matched.sort((a, b) => b.lastUpdateMs - a.lastUpdateMs);
    }

    return matched.map((entry) => entry.device);
  }, [indexedDevices, deferredKeyword, filter.statuses, filter.groups, filterSort]);

  // 3. Publicar lista filtrada solo cuando cambia el resultado del filtro
  useEffect(() => {
    setFilteredDevices(filteredDevicesList);
  }, [filteredDevicesList, setFilteredDevices]);

  // 4. Actualizar posiciones filtradas para el mapa (rápido: lookup directo por ID)
  useEffect(() => {
    if (!filterMap) {
      setFilteredPositions(Object.values(positions));
      return;
    }
    const nextPositions = [];
    for (let i = 0; i < filteredDevicesList.length; i += 1) {
      const pos = positions[filteredDevicesList[i].id];
      if (pos) nextPositions.push(pos);
    }
    setFilteredPositions(nextPositions);
  }, [filteredDevicesList, filterMap, positions, setFilteredPositions]);
};
