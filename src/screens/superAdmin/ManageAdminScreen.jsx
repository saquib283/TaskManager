import React, { useState, useEffect, useContext, useCallback, useMemo, useRef } from 'react';
import { View, Text, FlatList, Pressable, StyleSheet, Dimensions, ActivityIndicator, Alert, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Searchbar } from 'react-native-paper';
import Ionicons from 'react-native-vector-icons/Ionicons';
import firestore from '@react-native-firebase/firestore';
import auth from '@react-native-firebase/auth';

import { STATUS } from '../../utils/statusUtils';
import { ThemeContext } from '../../context/ThemeContext';

import AssignUserModal from './components/AssignUserModal';
import AddTaskModal from './components/AddTaskModal';
import AdminCard from './components/AdminCard';
import ViewAdminTasksModal from './components/ViewAdminTasksModal';

const GEONAMES_USERNAME = 'starshield';
const GEONAMES_ENDPOINTS = [
  {
    name: 'nearestAddress',
    buildUrl: (lat, lng) =>
      `https://secure.geonames.org/findNearestAddressJSON?lat=${lat}&lng=${lng}&username=${GEONAMES_USERNAME}`,
    extractor: (data) => data?.address,
  },
  {
    name: 'nearby',
    buildUrl: (lat, lng) =>
      `https://secure.geonames.org/findNearbyJSON?lat=${lat}&lng=${lng}&style=FULL&username=${GEONAMES_USERNAME}`,
    extractor: (data) => data?.geonames?.[0],
  },
  {
    name: 'nearbyPlaces',
    buildUrl: (lat, lng) =>
      `https://secure.geonames.org/findNearbyPlaceNameJSON?lat=${lat}&lng=${lng}&style=FULL&username=${GEONAMES_USERNAME}`,
    extractor: (data) => data?.geonames?.[0],
  },
];

const useScreenWidth = () => Dimensions.get('window').width;

const extractCoordinates = (location) => {
  if (!location) {
    return { latitude: undefined, longitude: undefined };
  }

  const latitude =
    location.latitude ??
    location.lattitude ??
    location.Latitude ??
    location.Lattitude ??
    null;

  const longitude =
    location.longitude ??
    location.longtitude ??
    location.Longitude ??
    location.Longtitude ??
    null;

  const latValue = latitude != null ? Number(latitude) : undefined;
  const lonValue = longitude != null ? Number(longitude) : undefined;

  return {
    latitude: Number.isFinite(latValue) ? latValue : undefined,
    longitude: Number.isFinite(lonValue) ? lonValue : undefined,
  };
};

const formatCoordinates = (latitude, longitude) => {
  if (latitude == null || longitude == null) {
    return undefined;
  }
  return `(${latitude.toFixed(3)}, ${longitude.toFixed(3)})`;
};

const formatAddressFromRecord = (location = {}) => {
  if (!location) return null;
  if (typeof location === 'string') {
    const trimmed = location.trim();
    return trimmed.length ? trimmed : null;
  }
  if (typeof location !== 'object') {
    return null;
  }

  const formattedString =
    location.formattedAddress ||
    location.formatted ||
    location.displayName ||
    location.display_name ||
    location.addressString ||
    location.fullAddress ||
    location.description ||
    null;
  if (formattedString) {
    return formattedString;
  }

  const mergedSource = {
    ...location,
    ...(typeof location.address === 'object' && location.address
      ? location.address
      : {}),
  };

  const houseNumber = mergedSource.houseNumber || mergedSource.streetNumber || mergedSource.number;
  const primaryStreet =
    mergedSource.street ||
    mergedSource.streetName ||
    mergedSource.road ||
    mergedSource.addressLine ||
    mergedSource.addressLine1 ||
    mergedSource.streetAddress ||
    mergedSource.address ||
    null;
  const secondaryStreet = mergedSource.addressLine2 || mergedSource.landmark || null;

  const locality =
    mergedSource.locality ||
    mergedSource.localityName ||
    mergedSource.subLocality ||
    mergedSource.sublocality ||
    mergedSource.neighbourhood ||
    mergedSource.neighborhood ||
    mergedSource.area ||
    mergedSource.suburb ||
    mergedSource.village ||
    null;
  const city = mergedSource.city || mergedSource.town || mergedSource.municipality || mergedSource.district || null;
  const state = mergedSource.state || mergedSource.province || mergedSource.region || mergedSource.stateName || null;
  const postal = mergedSource.postalCode || mergedSource.zip || mergedSource.pin || mergedSource.pinCode || mergedSource.postcode || null;
  const country = mergedSource.country || mergedSource.countryName || null;

  const parts = [];
  if (houseNumber && primaryStreet) {
    parts.push(`${houseNumber} ${primaryStreet}`);
  } else if (primaryStreet) {
    parts.push(primaryStreet);
  }
  if (secondaryStreet) {
    parts.push(secondaryStreet);
  }
  [locality, city, state, postal, country].forEach(part => {
    if (part) parts.push(part);
  });

  if (parts.length) {
    return parts.join(', ');
  }

  return mergedSource.label || mergedSource.name || null;
};

const appendUniquePart = (parts, value) => {
  if (!value) return;
  const trimmed = String(value).trim();
  if (!trimmed) return;
  const lower = trimmed.toLowerCase();
  if (!parts.some(existing => existing.toLowerCase() === lower)) {
    parts.push(trimmed);
  }
};

const formatGeoNamesRecord = (record) => {
  if (!record) return null;

  const streetLine = (() => {
    const number = record.streetNumber || record.houseNumber;
    if (number && record.street) return `${number} ${record.street}`;
    if (record.street) return record.street;
    return null;
  })();

  const placeParts = [];
  appendUniquePart(placeParts, streetLine);
  appendUniquePart(placeParts, record.name);
  appendUniquePart(placeParts, record.asciiName);
  appendUniquePart(placeParts, record.toponymName);
  appendUniquePart(placeParts, record.neighbourhood || record.neighborhood);
  appendUniquePart(placeParts, record.locality);
  appendUniquePart(placeParts, record.adminName3);
  appendUniquePart(placeParts, record.adminName2);
  appendUniquePart(placeParts, record.adminName1);
  appendUniquePart(placeParts, record.postalcode || record.postcode || record.postalCode);
  appendUniquePart(placeParts, record.countryName || record.country);

  if (placeParts.length) {
    return placeParts.join(', ');
  }

  return formatAddressFromRecord(record);
};

const reverseGeocodeWithGeoNames = async (latitude, longitude, logPrefix = '[ManageAdminScreen]') => {
  for (const endpoint of GEONAMES_ENDPOINTS) {
    try {
      const url = endpoint.buildUrl(latitude, longitude);

      const response = await fetch(url);
      if (!response.ok) {
        const errorText = await response.text();
        console.warn(`${logPrefix} GeoNames request failed (${endpoint.name})`, {
          status: response.status,
          body: errorText,
        });
        continue;
      }

      const data = await response.json();
      if (data?.status?.value) {
        console.warn(
          `${logPrefix} GeoNames API error (${endpoint.name})`,
          data.status,
        );
        continue;
      }

      const record = endpoint.extractor(data);
      console.log(
        `${logPrefix} GeoNames ${endpoint.name} response`,
        {
          coordinates: { latitude, longitude },
          record,
        },
      );
      const formatted = formatGeoNamesRecord(record);
      if (formatted) {
        return formatted;
      }
    } catch (error) {
      console.error(`${logPrefix} GeoNames request error (${endpoint.name})`, error);
    }
  }
  return null;
};

const getLocationLabel = async (location) => {
  const directAddress = formatAddressFromRecord(location);
  if (directAddress) return directAddress;

  const { latitude, longitude } = extractCoordinates(location || {});
  if (latitude == null || longitude == null) {
    if (location) {
      console.warn('[ManageAdminScreen] Missing coordinates for location record', location);
    }
    return 'Location unavailable';
  }

  const fallback = formatCoordinates(latitude, longitude) || 'Location unavailable';

  const resolved = await reverseGeocodeWithGeoNames(latitude, longitude);
  if (resolved) {
    return resolved;
  }

  return fallback;
};

const TASK_STATUS_DESCRIPTORS = [
  { field: 'pendingTasks', status: STATUS.PENDING },
  { field: 'inprogressTasks', status: STATUS.IN_PROGRESS },
  { field: 'completedTasks', status: STATUS.COMPLETED },
  { field: 'rejectedTasks', status: STATUS.REJECTED },
];

const countMatchingTasks = async (query) => {
  try {
    const snapshot = await query.count().get();
    return snapshot?.data()?.count ?? 0;
  } catch (error) {
    console.error('[ManageAdminScreen] aggregate count error', error);
    return 0;
  }
};

const buildAdminTaskStats = async (adminIds = []) => {
  const results = {};
  for (const adminId of adminIds) {
    if (!adminId) continue;
    const baseQuery = firestore().collection('tasks').where('assignedBy', '==', adminId);
    const counts = {
      totalTasks: await countMatchingTasks(baseQuery),
      pendingTasks: 0,
      inprogressTasks: 0,
      completedTasks: 0,
      rejectedTasks: 0,
    };

    await Promise.all(
      TASK_STATUS_DESCRIPTORS.map(async ({ field, status }) => {
        const statusQuery = firestore()
          .collection('tasks')
          .where('assignedBy', '==', adminId)
          .where('status', '==', status);
        counts[field] = await countMatchingTasks(statusQuery);
      }),
    );

    results[adminId] = counts;
  }
  return results;
};

const ManageAdminScreen = () => {
  const { theme } = useContext(ThemeContext);
  const screenWidth = useScreenWidth();
  const scale = screenWidth / 375;

  const [loading, setLoading] = useState(true);
  const [admins, setAdmins] = useState([]);
  const [users, setUsers] = useState([]);
  const [adminStats, setAdminStats] = useState({});
  const [search, setSearch] = useState('');

  const [assignModalVisible, setAssignModalVisible] = useState(false);
  const [taskModalVisible, setTaskModalVisible] = useState(false);
  const [viewTasksModal, setViewTasksModal] = useState({ isVisible: false, admin: null });
  const [targetAdmin, setTargetAdmin] = useState(null);
  const [adminLocations, setAdminLocations] = useState({});
  const adminLocationsRef = useRef(adminLocations);

  const currentUid = auth().currentUser?.uid || null;

  const filteredAdmins = useMemo(() => {
    if (!search) return admins;
    const q = search.toLowerCase();
    return admins.filter(a =>
      (a.name && a.name.toLowerCase().includes(q)) ||
      (a.email && a.email.toLowerCase().includes(q)) ||
      (a.phone && a.phone.includes(q))
    );
  }, [admins, search]);

  const fetchAdminsData = useCallback(async () => {
    setLoading(true);
    try {
      const usersSnap = await firestore().collection('users').get();
      const all = usersSnap.docs.map(doc => ({ uid: doc.id, ...doc.data() }));
      const adminList = all.filter(u => String(u.role || '').toLowerCase() === 'admin');
      const regularUsers = all.filter(u => String(u.role || '').toLowerCase() === 'user');

      setAdmins(adminList);
      setUsers(regularUsers);

      const adminIds = adminList.map(admin => admin.uid).filter(Boolean);
      const stats = await buildAdminTaskStats(adminIds);
      setAdminStats(stats);
    } catch (error) {
      console.error('[ManageAdminScreen] fetch error', error);
      Alert.alert('Error', 'Failed to load admin data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAdminsData(); }, [fetchAdminsData]);

  useEffect(() => {
    adminLocationsRef.current = adminLocations;
  }, [adminLocations]);

  useEffect(() => {
    if (!admins.length) {
      return;
    }

    const adminsWithCoordinates = admins.filter(admin => {
      const { latitude, longitude } = extractCoordinates(admin?.location);
      return latitude != null && longitude != null;
    });

    if (!adminsWithCoordinates.length) {
      return;
    }

    const applyUpdates = (updates) => {
      if (!Object.keys(updates).length) {
        return;
      }
      setAdminLocations(prev => {
        const next = { ...prev, ...updates };
        adminLocationsRef.current = next;
        return next;
      });
    };

    const pendingAdmins = adminsWithCoordinates.filter(admin => !adminLocationsRef.current[admin.uid]);
    if (!pendingAdmins.length) {
      return;
    }

    let cancelled = false;

    const resolveLocations = async () => {
      const updates = {};
      const queue = [...pendingAdmins];
      const workers = Array.from({ length: Math.min(3, queue.length) }, () => (async () => {
        while (queue.length && !cancelled) {
          const admin = queue.shift();
          if (!admin) continue;
          const resolved = await getLocationLabel(admin.location);
          updates[admin.uid] = resolved;
          if (admin.id) {
            updates[admin.id] = resolved;
          }
        }
      })());

      await Promise.all(workers);
      if (!cancelled) {
        applyUpdates(updates);
      }
    };

    resolveLocations();

    return () => {
      cancelled = true;
    };
  }, [admins]);


  const assignUsersToAdmin = useCallback(async (userIds, adminId) => {
    if (!userIds?.length || !adminId) return false;
    try {
      const batch = firestore().batch();
      userIds.forEach(uid => {
        const ref = firestore().collection('users').doc(uid);
        batch.update(ref, { adminId });
      });
      await batch.commit();
      Alert.alert('Success', 'Users assigned to admin.');
      fetchAdminsData();
      return true;
    } catch (e) {
      console.error('[ManageAdminScreen] assign error', e);
      Alert.alert('Error', 'Failed to assign users.');
      return false;
    }
  }, [fetchAdminsData]);

  const createTaskInFirestore = useCallback(async (taskData) => {
    try {
      const data = {
        ...taskData,
        status: STATUS.PENDING,
        assignedBy: currentUid,
        createdAt: firestore.FieldValue.serverTimestamp(),
        updatedAt: firestore.FieldValue.serverTimestamp(),
        workLocation: taskData.workLocation || 'wfh',
      };
      const ref = await firestore().collection('tasks').add(data);
      await ref.update({ taskId: ref.id });
      Alert.alert('Success', 'Task created successfully.');
      return true;
    } catch (e) {
      console.error('[ManageAdminScreen] create task error', e);
      Alert.alert('Error', 'Failed to create task.');
      return false;
    }
  }, [currentUid]);

  const handleChangeRole = useCallback((admin) => {
    Alert.alert(
      'Change Role',
      `Demote ${admin.name || 'this admin'} to User?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm', style: 'destructive', onPress: async () => {
            try {
              await firestore().collection('users').doc(admin.uid).update({ role: 'user' });
              fetchAdminsData();
            } catch (e) {
              Alert.alert('Error', 'Failed to update role.');
            }
          }
        }
      ]
    );
  }, [fetchAdminsData]);

  const styles = useMemo(() => StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.colors.background },
    header: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 8 },
    title: { fontSize: 18 * scale, fontWeight: '700', color: theme.colors.text },
    list: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 120 },
    adminCard: { borderWidth: 1, marginHorizontal: 4, borderColor: theme.colors.border },
    cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    adminName: { fontWeight: '700' },
    emailRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
    viewTasksButton: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
    viewTasksText: { marginLeft: 6, fontWeight: '600' },
    infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 10, marginTop: 10, borderTopWidth: 1 },
    infoPill: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 10, borderRadius: 20, gap: 6 },
    infoText: { fontWeight: '600' },
    actionRow: { flexDirection: 'row', justifyContent: 'space-between', padding: 12, borderWidth: 1, borderTopWidth: 0, borderRadius: 12, borderTopLeftRadius: 0, borderTopRightRadius: 0, borderColor: theme.colors.border },
    actionButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 8, borderWidth: 1 },
    actionButtonText: { marginLeft: 6, fontWeight: '700' },
    modalContent: { padding: 16 },
    modalHeader: { fontWeight: '700', marginBottom: 10 },
    searchBar: { marginHorizontal: 12, marginTop: 8, marginBottom: 4 },
    actionButtonSpace: { marginHorizontal: 6 },
  }), [theme, scale]);

  const renderAdmin = ({ item }) => (
    <AdminCard
      item={item}
      theme={theme}
      scale={scale}
      users={users}
      adminStats={adminStats}
      styles={styles}
      onPressViewTasks={() => setViewTasksModal({ isVisible: true, admin: item })}
      onPressChangeRole={() => handleChangeRole(item)}
      onPressAssignUser={() => { setTargetAdmin(item); setAssignModalVisible(true); }}
      onPressAssignTask={() => { setTargetAdmin(item); setTaskModalVisible(true); }}
      onCardPress={() => { }}
      locationLabel={adminLocations[item.uid] || adminLocations[item.id]}
      coordinates={extractCoordinates(item.location)}
    />
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Ionicons name="person-circle-outline" size={22 * scale} color={theme.colors.primary} />
        <Text style={styles.title}>Manage Admins</Text>
      </View>
      <Searchbar placeholder="Search admins" value={search} onChangeText={setSearch} style={[styles.searchBar, { backgroundColor: theme.colors.card }]} inputStyle={{ color: theme.colors.text }} iconColor={theme.colors.text} />
      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} size="large" color={theme.colors.primary} />
      ) : (
        <FlatList data={filteredAdmins} renderItem={renderAdmin} keyExtractor={(item) => item.uid} contentContainerStyle={styles.list} ListEmptyComponent={<Text style={{ color: theme.colors.text, opacity: 0.7, textAlign: 'center', marginTop: 40 }}>No admins found</Text>} />
      )}

      {/* Assign Users Modal */}
      <AssignUserModal
        isModalVisible={assignModalVisible}
        setIsModalVisible={setAssignModalVisible}
        targetAdmin={targetAdmin}
        assignUsersToAdmin={assignUsersToAdmin}
        theme={theme}
        styles={styles}
      />

      {/* Add Task Modal (assign a task to the selected Admin) */}
      <AddTaskModal
        isModalVisible={taskModalVisible}
        setIsModalVisible={setTaskModalVisible}
        assignedToId={targetAdmin?.uid || null}
        assignedToName={targetAdmin?.name || targetAdmin?.email || 'Admin'}
        createTaskInFirestore={createTaskInFirestore}
        theme={theme}
        styles={styles}
      />

      {/* View Admin Tasks Modal */}
      <ViewAdminTasksModal
        isVisible={viewTasksModal.isVisible}
        onDismiss={() => setViewTasksModal({ isVisible: false, admin: null })}
        admin={viewTasksModal.admin}
        theme={theme}
      />

    </SafeAreaView>
  );
};

export default ManageAdminScreen;


