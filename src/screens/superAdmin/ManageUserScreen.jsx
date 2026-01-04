import React, { useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
    View,
    Text,
    FlatList,
    Pressable,
    StyleSheet,
    Dimensions,
    Alert,
    ActivityIndicator,
    Platform,

}
    from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
    Searchbar,
    Portal,
    Modal,
} from 'react-native-paper';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { ThemeContext } from '../../context/ThemeContext';
import { useFocusEffect } from '@react-navigation/native';

import firestore from '@react-native-firebase/firestore';
import auth from '@react-native-firebase/auth';
import ViewUserTasksModal from "./components/ViewUserTasksModal"
import AdminPickerModal from "./components/AdminPickerModal"
import UserCard from "./components/UserCard";
import TaskFormModal from '../../components/tasks/TaskFormModal';

import { STATUS, STATUS_OPTIONS, normalizeStatus } from '../../utils/statusUtils';

const GEONAMES_USERNAME = 'starshield';
const GEONAMES_ENDPOINTS = [
    {
        name: 'nearestAddress',
        buildUrl: (lat, lng) => `https://secure.geonames.org/findNearestAddressJSON?lat=${lat}&lng=${lng}&username=${GEONAMES_USERNAME}`,
        extractor: (data) => data?.address,
    },
    {
        name: 'nearby',
        buildUrl: (lat, lng) => `https://secure.geonames.org/findNearbyJSON?lat=${lat}&lng=${lng}&style=FULL&username=${GEONAMES_USERNAME}`,
        extractor: (data) => data?.geonames?.[0],
    },
    {
        name: 'nearbyPlaces',
        buildUrl: (lat, lng) => `https://secure.geonames.org/findNearbyPlaceNameJSON?lat=${lat}&lng=${lng}&style=FULL&username=${GEONAMES_USERNAME}`,
        extractor: (data) => data?.geonames?.[0],
    },
];

const useScreenWidth = () => {
    const screenWidth = Dimensions.get('window').width;
    return screenWidth;
};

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
    if (typeof location !== 'object') return null;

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
        mergedSource.city ||
        null;
    const city = mergedSource.city || mergedSource.town || mergedSource.municipality || mergedSource.district || null;
    const state = mergedSource.state || mergedSource.province || mergedSource.region || mergedSource.stateName || null;
    const postal = mergedSource.postalCode || mergedSource.zip || mergedSource.pin || mergedSource.pinCode || mergedSource.postcode || null;
    const country = mergedSource.country || mergedSource.countryName || null;

    const parts = [];
    if (houseNumber && primaryStreet) parts.push(`${houseNumber} ${primaryStreet}`);
    else if (primaryStreet) parts.push(primaryStreet);
    if (secondaryStreet) parts.push(secondaryStreet);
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

const reverseGeocodeWithGeoNames = async (latitude, longitude, logPrefix = '[ManageUsersScreen]') => {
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
                console.warn(`${logPrefix} GeoNames API error (${endpoint.name})`, data.status);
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
            console.warn('[ManageUsersScreen] Missing coordinates for location record', location);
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

const USER_STATUS_DESCRIPTORS = [
    { field: 'pending', status: STATUS.PENDING },
    { field: 'inprogress', status: STATUS.IN_PROGRESS },
    { field: 'completed', status: STATUS.COMPLETED },
    { field: 'rejected', status: STATUS.REJECTED },
];

const countMatchingTasks = async (query) => {
    try {
        const snapshot = await query.count().get();
        return snapshot?.data()?.count ?? 0;
    } catch (error) {
        console.error('[ManageUsersScreen] aggregate count error', error);
        return 0;
    }
};

const buildUserTaskStats = async (userIds = []) => {
    const stats = {};
    for (const userId of userIds) {
        if (!userId) continue;
        const userStats = {
            pending: 0,
            inprogress: 0,
            completed: 0,
            rejected: 0,
        };
        await Promise.all(
            USER_STATUS_DESCRIPTORS.map(async ({ field, status }) => {
                const query = firestore()
                    .collection('tasks')
                    .where('assignedTo', '==', userId)
                    .where('status', '==', status);
                userStats[field] = await countMatchingTasks(query);
            }),
        );
        stats[userId] = userStats;
    }
    return stats;
};
const handleMakeAdmin = async (userToPromote, setUsers, setAdmins, setIsLoading, handleDismiss) => {

    if (!userToPromote || userToPromote.role?.toLowerCase() !== 'user') {
        Alert.alert("Error", "Invalid user selected for promotion, or user is already an admin.");
        return;
    }

    Alert.alert(
        'Confirm Promotion',
        `Are you sure you want to promote ${userToPromote.name} to Admin?`,
        [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Promote',
                style: 'destructive',
                onPress: async () => {
                    setIsLoading(true);
                    try {

                        await firestore().collection('users').doc(userToPromote.uid).update({
                            role: 'admin',

                            adminId: null
                        });

                        setUsers(prevUsers => prevUsers.filter(u => u.uid !== userToPromote.uid));

                        setAdmins(prevAdmins => [
                            ...prevAdmins,
                            { ...userToPromote, role: 'admin', adminId: null }
                        ]);

                        Alert.alert('Success', `${userToPromote.name} is now an administrator!`);
                        handleDismiss();

                    } catch (error) {

                        console.error("Error promoting user to admin:", error);
                        Alert.alert('Error', 'Failed to update user role. Check Firebase permissions.');
                    } finally {
                        setIsLoading(false);
                    }
                },
            },
        ]
    );
};

const ActionButton = ({ icon, label, onPress, color = 'blue', disabled = false, screenWidth, theme }) => (

    <Pressable
        onPress={disabled ? null : onPress}
        disabled={disabled}
        style={({ pressed }) => [
            styles.actionButton,
            {
                backgroundColor: pressed && !disabled ? color + '33' : theme.colors.card,
                borderColor: disabled ? theme.colors.textSecondary + '66' : color,
                width: (screenWidth / 3) - 32,
                marginHorizontal: 8,
                opacity: disabled ? 0.5 : (pressed ? 0.8 : 1)
            }
        ]}
    >
        <Ionicons name={icon} size={12 * (screenWidth / 375)} color={disabled ? theme.colors.text + '99' : color} style={{ marginRight: 2 }} />
        <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            style={[
                styles.actionButtonText,
                { color: disabled ? theme.colors.text + '99' : color, fontSize: 10 * (screenWidth / 375) }
            ]}
        >
            {label}
        </Text>
    </Pressable>
);

// AdminPickerModal extracted to ./components/AdminPickerModal

// User card extracted to ./components/UserCard
// UserCard extracted to ./components/UserCard


const ManageUsersScreenUI = () => {
    const { theme } = useContext(ThemeContext);
    const screenWidth = useScreenWidth();
    const scale = screenWidth / 375;
    const [viewTasksModal, setViewTasksModal] = useState({
        isVisible: false,
        user: null,
    });

    const [currentUserId, setCurrentUserId] = useState(null);

    const [isLoading, setIsLoading] = useState(true);
    const [users, setUsers] = useState([]);
    const [admins, setAdmins] = useState([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [userLocations, setUserLocations] = useState({});

    const [taskModalData, setTaskModalData] = useState({
        isVisible: false,
        user: null,
    });

    const [selectedUserForAdminAction, setSelectedUserForAdminAction] = useState(null);
    const [adminOptionsModalVisible, setAdminOptionsModalVisible] = useState(false);
    const [changeAdminModalVisible, setChangeAdminModalVisible] = useState(false);

    const [statusFilter, setStatusFilter] = useState(null); // null = All
    const [userTaskStats, setUserTaskStats] = useState({}); // uid => counts

    const fetchUsersData = useCallback(async () => {
        setIsLoading(true);
        try {
            const user = auth().currentUser;
            if (!user) {
                Alert.alert("Authentication Error", "No authenticated user found.");
                setCurrentUserId(null);
                return;
            }

            setCurrentUserId(user.uid);

            const usersSnapshot = await firestore().collection('users').get();

            const allUsersData = usersSnapshot.docs.map(doc => ({
                uid: doc.id,
                ...doc.data(),
            }));

            const regularUsers = allUsersData.filter(u =>
                u.role && u.role.toLowerCase() === 'user'
            );

            const adminList = allUsersData.filter(u =>
                u.role && (u.role.toLowerCase() === 'admin' || u.role.toLowerCase() === 'superadmin')
            );

            setUsers(regularUsers);
            setAdmins(adminList);

        } catch (error) {
            console.error("Error fetching users from Firebase:", error);
            Alert.alert("Error", "Failed to load user data. Check your Firebase connection and rules.");
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        const run = async () => {
            if (!users.length) {
                if (!cancelled) setUserTaskStats({});
                return;
            }
            const ids = users.map(u => u.uid).filter(Boolean);
            const stats = await buildUserTaskStats(ids);
            if (!cancelled) {
                setUserTaskStats(stats);
            }
        };
        run();
        return () => {
            cancelled = true;
        };
    }, [users]);

    useFocusEffect(
        useCallback(() => {
            fetchUsersData();

            return () => {

            };
        }, [fetchUsersData])
    );

    const styles = useMemo(() => StyleSheet.create({
        loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.background },
        pageTitle: { fontWeight: 'bold', paddingHorizontal: 16, paddingTop: 10, color: theme.colors.text },
        searchBarList: { borderRadius: 10, elevation: 1, backgroundColor: theme.colors.card },
        userCard: { borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 3 },
        cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
        viewTasksButton: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border },
        viewTasksText: { fontSize: 10, fontWeight: '600', marginLeft: 4, color: theme.colors.text },
        userName: { fontWeight: '900', flexShrink: 1, marginRight: 10, color: theme.colors.text },
        roleBadge: { borderRadius: 15, paddingHorizontal: 8, paddingVertical: 3 },
        roleText: { color: '#fff', fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase' },
        emailRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
        userContactText: { flexShrink: 1, color: theme.colors.textSecondary },
        infoRow: { flexDirection: 'column', justifyContent: 'space-between', paddingTop: 10, marginTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border },
        infoPill: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 20, flex: 1, marginHorizontal: 4, justifyContent: 'flex-start' },
        infoText: { marginLeft: 5, fontWeight: '600', flexShrink: 1, color: theme.colors.text },
        actionRow: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', paddingVertical: 8, borderBottomLeftRadius: 12, borderBottomRightRadius: 12, borderLeftWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderColor: theme.colors.border, marginTop: -1 },
        actionButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
        actionButtonText: { fontWeight: '700', textTransform: 'uppercase', color: theme.colors.text },
        emptyContainer: { marginTop: 50, alignItems: 'center', padding: 20 },
        paperModalContainer: { padding: 20, marginHorizontal: 20, borderRadius: 10, alignSelf: 'center', width: '90%', maxWidth: 500, backgroundColor: theme.colors.card },
        modalTitle: { fontSize: 20, fontWeight: 'bold', marginBottom: 15, textAlign: 'center', color: theme.colors.text },
        modalLabel: { fontSize: 12, marginBottom: 5, color: theme.colors.textSecondary },
        modalButtonRow: { flexDirection: 'row', justifyContent: 'space-between' },
        modalButton: { flex: 1, padding: 12, borderRadius: 8, alignItems: 'center' },
        modalButtonCancel: { marginRight: 10, backgroundColor: theme.colors.textSecondary },
        modalButtonSubmit: { marginLeft: 10 },
        modalButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
        adminModalOption: { paddingVertical: 10 },
        adminModalOptionButton: { flexDirection: 'row', alignItems: 'center', padding: 15, borderTopWidth: 1, borderTopColor: theme.colors.border },
        adminModalOptionText: { marginLeft: 15, fontSize: 16, fontWeight: '600', color: theme.colors.text },
        adminListItem: { padding: 12, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
        adminEmptyText: { textAlign: 'center', paddingVertical: 20, color: theme.colors.textSecondary },
    }), [theme]);

    const filteredUsers = users.filter(user =>
        (user.name?.toLowerCase() || '').includes(searchTerm.toLowerCase()) ||
        (user.email?.toLowerCase() || '').includes(searchTerm.toLowerCase())
    );

    const locationsRef = useRef(userLocations);
    useEffect(() => {
        locationsRef.current = userLocations;
    }, [userLocations]);

    useEffect(() => {
        if (!users.length) {
            return;
        }

        const usersWithLocation = users.filter(user => user?.location);

        if (!usersWithLocation.length) {
            return;
        }

        const applyUpdates = (updates) => {
            if (!Object.keys(updates).length) {
                return;
            }
            setUserLocations(prev => {
                const next = { ...prev, ...updates };
                locationsRef.current = next;
                return next;
            });
        };

        const pendingUsers = usersWithLocation.filter(user => !locationsRef.current[user.uid]);
        if (!pendingUsers.length) {
            return;
        }

        let cancelled = false;

        const resolveLocations = async () => {
            const updates = {};
            const queue = [...pendingUsers];
            const workers = Array.from({ length: Math.min(3, queue.length) }, () => (async () => {
                while (queue.length && !cancelled) {
                    const user = queue.shift();
                    if (!user) continue;
                    updates[user.uid] = await getLocationLabel(user.location);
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
    }, [users]);

    const handleTaskAssignSubmit = async ({ title, description, deadline, remark, workLocation }) => {
        if (!taskModalData.user) {
            Alert.alert("Error", "No user selected for assignment.");
            return false;
        }

        if (!currentUserId) {
            Alert.alert("Error", "Assignment failed: Current user ID not available.");
            return false;
        }

        try {
            const assignedToUid = taskModalData.user.uid;
            const now = firestore.Timestamp.now();
            const taskPayload = {
                title: title.trim(),
                description: description.trim(),
                deadline: firestore.Timestamp.fromDate(deadline),
                assignedBy: currentUserId,
                assignedTo: assignedToUid,
                createdBy: currentUserId,
                createdAt: now,
                updatedAt: now,
                status: STATUS.PENDING,
                assignedToIsAdmin: false,
                workLocation: workLocation || 'wfh',
            };

            if (remark) {
                taskPayload.remarks = [{
                    text: remark,
                    addedBy: currentUserId,
                    timestamp: now,
                }];
            }

            const docRef = await firestore().collection('tasks').add(taskPayload);
            await docRef.update({ taskId: docRef.id });

            Alert.alert("Success", `Task assigned to ${taskModalData.user.name}!`);
            handleModalDismiss();
            await fetchUsersData();
            return true;
        } catch (error) {
            console.error("Error saving task to Firebase:", error);
            Alert.alert("Error", "Failed to assign task. Check Firebase rules/permissions.");
            return false;
        }
    };

    const handleModalDismiss = () => {
        setTaskModalData({ isVisible: false, user: null });
    };

    const handleAdminOptionsDismiss = () => {
        setAdminOptionsModalVisible(false);
        setSelectedUserForAdminAction(null);
    };

    const openAdminOptionsModal = () => {
        setAdminOptionsModalVisible(true);
    };

    const handleChangeAdminClick = () => {
        setAdminOptionsModalVisible(false);
        setChangeAdminModalVisible(true);
    };

    const handleRemoveAdminClick = () => {
        setAdminOptionsModalVisible(false);
        const userItem = selectedUserForAdminAction;
        if (userItem) {
            const assignedAdminName = (admins.find(admin => admin.uid === userItem.adminId)?.name) || 'Admin';

            Alert.alert(
                'Confirm Removal',
                `Are you sure you want to remove ${assignedAdminName} as the admin for ${userItem.name}?`,
                [
                    { text: 'Cancel', style: 'cancel' },
                    {
                        text: 'Remove',
                        style: 'destructive',
                        onPress: async () => {
                            setIsLoading(true);
                            try {
                                await firestore().collection('users').doc(userItem.uid).update({ adminId: null });

                                await fetchUsersData();
                                Alert.alert('Success', `Admin successfully removed for ${userItem.name}.`);
                            } catch (error) {
                                console.error("Error removing admin:", error);
                                Alert.alert('Error', 'Failed to remove admin. Please check permissions.');
                            } finally {
                                setIsLoading(false);
                                setSelectedUserForAdminAction(null);
                            }
                        },
                    },
                ]
            );
        }
    };

    const handleAdminPickerDismiss = () => {
        setChangeAdminModalVisible(false);
    };

    if (isLoading) {
        return (
            <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top', 'bottom']}>
                <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color={theme.colors.primary} />
                    <Text style={{ color: theme.colors.text, marginTop: 10 }}>Loading user data...</Text>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <Portal.Host>
            <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top', 'bottom']}>
                <Text style={[styles.pageTitle, { color: theme.colors.text, fontSize: 24 * scale, marginBottom: 10 }]}>
                    Manage Users
                </Text>

                <Searchbar
                    placeholder="Search Users..."
                    onChangeText={setSearchTerm}
                    value={searchTerm}
                    style={[styles.searchBarList, { backgroundColor: theme.colors.card, marginHorizontal: 16, marginBottom: 16 }]}
                    inputStyle={{ color: theme.colors.text }}
                    iconColor={theme.colors.text}
                />

                <FlatList
                    data={filteredUsers}
                    renderItem={({ item }) => (
                        <UserCard
                            item={item}
                            theme={theme}
                            screenWidth={screenWidth}
                            admins={admins}
                            setUsers={setUsers}
                            setTaskModalData={setTaskModalData}
                            openAdminOptionsModal={openAdminOptionsModal}
                            openChangeAdminModal={handleChangeAdminClick}
                            setSelectedUserForAdminAction={setSelectedUserForAdminAction}
                            setIsLoading={setIsLoading}
                            openViewTasksModal={(user) => setViewTasksModal({ isVisible: true, user })}
                            styles={styles}
                            locationLabel={userLocations[item.uid]}
                            coordinates={extractCoordinates(item.location)}
                        />
                    )}
                    style={{ marginBottom: 50 }}
                    keyExtractor={item => item.uid}
                    contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120 }}
                    ListEmptyComponent={
                        <View style={styles.emptyContainer}>
                            <Ionicons name="person-outline" size={50 * scale} color={theme.colors.text} />
                            <Text style={{ color: theme.colors.text, marginTop: 10 * scale }}>
                                No users found.
                            </Text>
                        </View>
                    }

                />
            </SafeAreaView>

            <TaskFormModal
                visible={taskModalData.isVisible}
                onDismiss={handleModalDismiss}
                onSubmit={handleTaskAssignSubmit}
                modalTitle={`Assign Task${taskModalData.user ? ` to ${taskModalData.user.name}` : ''}`}
                submitLabel="Assign Task"
                assigneeName={taskModalData.user ? (taskModalData.user.name || taskModalData.user.email) : undefined}
                initialValues={{}}
                includeWorkLocationSelection
            />

            { }
            <Portal>
                <Modal
                    visible={adminOptionsModalVisible && !!selectedUserForAdminAction}
                    onDismiss={handleAdminOptionsDismiss}
                    contentContainerStyle={[styles.paperModalContainer, { backgroundColor: theme.colors.card, width: '80%', padding: 0 }]}
                >
                    <View style={styles.adminModalOption}>
                        <Text style={[styles.modalTitle, { color: theme.colors.text, fontSize: 18, marginBottom: 10, padding: 10 }]}>
                            Admin Options for {selectedUserForAdminAction?.name || 'User'}
                        </Text>
                        <Pressable style={styles.adminModalOptionButton} onPress={handleChangeAdminClick}>
                            <Ionicons name="swap-horizontal-outline" size={24} color={theme.colors.primary} />
                            <Text style={[styles.adminModalOptionText, { color: theme.colors.primary }]}>Change Admin</Text>
                        </Pressable>
                        <Pressable style={styles.adminModalOptionButton} onPress={handleRemoveAdminClick}>
                            <Ionicons name="person-remove-outline" size={24} color={theme.colors.notification} />
                            <Text style={[styles.adminModalOptionText, { color: theme.colors.notification }]}>Remove Admin</Text>
                        </Pressable>
                        <Pressable style={styles.adminModalOptionButton} onPress={() => handleMakeAdmin(selectedUserForAdminAction, setUsers, setAdmins, setIsLoading, handleAdminOptionsDismiss)}>
                            <Ionicons name="person-add-outline" size={24} color={theme.colors.notification} />
                            <Text style={[styles.adminModalOptionText, { color: theme.colors.notification }]}>Make Admin</Text>
                        </Pressable>
                    </View>
                </Modal>
            </Portal>

            <AdminPickerModal
                isVisible={changeAdminModalVisible && !!selectedUserForAdminAction}
                onDismiss={handleAdminPickerDismiss}
                admins={admins.filter(a => a.uid !== selectedUserForAdminAction?.uid)}
                currentUser={selectedUserForAdminAction}
                theme={theme}
                setUsers={setUsers}
                setIsLoading={setIsLoading}
                currentAdminId={selectedUserForAdminAction?.adminId}
                styles={styles}
            />
            <ViewUserTasksModal
                isVisible={viewTasksModal.isVisible}
                onDismiss={() => setViewTasksModal({ isVisible: false, user: null })}
                user={viewTasksModal.user}
                theme={theme}
            />

        </Portal.Host>
    );
};

const styles = StyleSheet.create({
    loadingContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    pageTitle: {
        fontWeight: 'bold',
        paddingHorizontal: 16,
        paddingTop: 10,
    },
    searchBarList: {
        borderRadius: 10,
        elevation: 1,
    },
    userCard: {
        borderWidth: 1,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
        elevation: 3,
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
    },
    viewTasksButton: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 10,
        borderWidth: 1,
    },
    viewTasksText: {
        fontSize: 10,
        fontWeight: '600',
        marginLeft: 4,
    },

    userName: {
        fontWeight: '900',
        flexShrink: 1,
        marginRight: 10,
    },
    roleBadge: {
        borderRadius: 15,
        paddingHorizontal: 8,
        paddingVertical: 3,
    },
    roleText: {
        color: 'white',
        fontSize: 10,
        fontWeight: 'bold',
        textTransform: 'uppercase',
    },
    emailRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 10,
    },
    userContactText: {
        flexShrink: 1,
    },
    infoRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingTop: 10,
        marginTop: 10,
        borderTopWidth: 1,
        // borderTopColor set in JSX using theme
    },
    infoPill: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 20,
        flex: 1,
        marginHorizontal: 4,
        justifyContent: 'flex-start',
    },
    infoText: {
        marginLeft: 5,
        fontWeight: '600',
        flexShrink: 1,
    },
    actionRow: {
        flexDirection: 'row',
        justifyContent: 'space-around',
        alignItems: 'center',
        paddingVertical: 8,
        borderBottomLeftRadius: 12,
        borderBottomRightRadius: 12,
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderBottomWidth: 1,
        borderColor: '#E5E7EB',
        marginTop: -1,
    },
    actionButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 8,
        borderRadius: 20,
        borderWidth: 1,

    },
    actionButtonText: {
        fontWeight: '700',
        textTransform: 'uppercase',
    },
    emptyContainer: {
        marginTop: 50,
        alignItems: 'center',
        padding: 20,
    },
    paperModalContainer: {
        padding: 20,
        marginHorizontal: 20,
        borderRadius: 10,
        alignSelf: 'center',
        width: '90%',
        maxWidth: 500,
    },
    modalTitle: {
        fontSize: 20,
        fontWeight: 'bold',
        marginBottom: 15,
        textAlign: 'center',
    },
    modalLabel: {
        fontSize: 12,
        marginBottom: 5,
    },
    modalButtonRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    modalButton: {
        flex: 1,
        padding: 12,
        borderRadius: 8,
        alignItems: 'center',
    },
    modalButtonCancel: {
        marginRight: 10,
        backgroundColor: '#9CA3AF',
    },
    modalButtonSubmit: {
        marginLeft: 10,
    },
    modalButtonText: {
        color: '#fff',
        fontWeight: 'bold',
        fontSize: 16,
    },
    adminModalOption: {
        paddingVertical: 10,
    },
    adminModalOptionButton: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 15,
        borderTopWidth: 1,
        borderTopColor: '#E5E7EB',
    },
    adminModalOptionText: {
        marginLeft: 15,
        fontSize: 16,
        fontWeight: '600',
    },
    adminListItem: {
        padding: 12,
        borderBottomWidth: 1,
    },
    adminEmptyText: {
        textAlign: 'center',
        paddingVertical: 20,
    }
});

export default ManageUsersScreenUI;














