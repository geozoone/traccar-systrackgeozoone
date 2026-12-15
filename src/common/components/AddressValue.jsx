import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link } from '@mui/material';
import { useTranslation } from './LocalizationProvider';
import { useCatch } from '../../reactHelper';

const resolvedAddressCache = new Map();

export const getCachedAddress = (latitude, longitude) => {
  if (latitude == null || longitude == null) return null;
  return resolvedAddressCache.get(`${Number(latitude).toFixed(5)},${Number(longitude).toFixed(5)}`) || null;
};

const AddressValue = ({ latitude, longitude, originalAddress }) => {
  const t = useTranslation();

  const addressEnabled = useSelector((state) => state.session.server.geocoderEnabled);

  const [address, setAddress] = useState();

  useEffect(() => {
    setAddress(originalAddress || getCachedAddress(latitude, longitude));
  }, [latitude, longitude, originalAddress]);

  const showAddress = useCatch(async () => {
    const query = new URLSearchParams({ latitude, longitude });
    const response = await fetch(`/api/server/geocode?${query.toString()}`);
    if (response.ok) {
      const text = await response.text();
      if (text && latitude != null && longitude != null) {
        resolvedAddressCache.set(`${Number(latitude).toFixed(5)},${Number(longitude).toFixed(5)}`, text);
      }
      setAddress(text);
    } else {
      throw Error(await response.text());
    }
  });

  if (address) {
    return address;
  }
  if (addressEnabled) {
    return (<Link href="#" onClick={showAddress}>{t('sharedShowAddress')}</Link>);
  }
  return '';
};

export default AddressValue;
