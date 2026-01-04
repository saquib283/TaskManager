import React, { useState, useEffect, useContext, useRef, useMemo, useCallback } from 'react';
import {
    View,
    Text,
    FlatList,
    TouchableOpacity,
    StyleSheet,
    Alert,
    ActivityIndicator,
    Modal,
    TextInput,
    Pressable,
    Animated,
    Easing,
    ScrollView, 
    Dimensions 
} from 'react-native';
import firestore from '@react-native-firebase/firestore';
import { normalizeStatus, statusLabel } from '../../utils/statusUtils';
import { ThemeContext } from '../../context/ThemeContext';
import auth from '@react-native-firebase/auth';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';

import { STATUS } from '../../utils/statusUtils';
import TaskCard from '../../components/tasks/TaskCard';
import RequestCard from '../../components/requests/RequestCard';

const submitRequest = async (currentUserId, requestType, requestDescription, userRole, recipientRole) => {
    const trimmed = requestDescription.trim();
    if (!trimmed) {
        Alert.alert('Missing Info', 'Please provide a description for your request.');
        return false;
    }

    try {
        const userDoc = await firestore().collection('users').doc(currentUserId).get();
        if (!userDoc.exists) {
            Alert.alert('Profile Missing', 'Unable to find your profile. Please try again.');
            return false;
        }

        const userData = userDoc.data() || {};
        const requestRef = firestore().collection('requests').doc();
        const requestId = requestRef.id;
        const timestamp = firestore.FieldValue.serverTimestamp();

        let recipientId = null;
        if (recipientRole === 'admin') {
            if (!userData.adminId) {
                Alert.alert('No Admin Assigned', 'You are not assigned to an admin. Please contact support.');
                return false;
            }
            recipientId = userData.adminId;
        }

        const newRequestData = {
            requestId,
            requesterId: currentUserId,
            requesterRole: userRole,
            requesterName: userData.name || userData.email || 'Admin',
            requesterContact: userData.phone || userData.email || '',
            recipientRole,
            recipientId,
            requestType,
            description: trimmed,
            status: 'new',
            createdAt: timestamp,
            updatedAt: timestamp,
        };

        await requestRef.set({
            ...newRequestData,
            remarks: [{
                id: `${requestId}-initial`,
                text: trimmed,
                authorId: currentUserId,
                authorRole: userRole,
                createdAt: new Date(),
            }],
        });
        Alert.alert('Success', `Your request has been sent to the ${recipientRole} team and is pending review.`);
        return true;
    } catch (error) {
        console.error('Error submitting request:', error);
        Alert.alert('Error', 'Failed to send request. Please try again.');
        return false;
    }
};

const getStatusBorderColor = (status) => {
    const s = String(status).toLowerCase();
    switch (s) {
        case 'pending': return '#1e90ff';
        case 'inprogress': return '#ffb300';
        case 'completed': return '#228b22';
        case 'rejected': return '#D32F2F';
        default: return '#cccccc';
    }
};

const withOpacity = (hex, alphaHex) => {
    if (typeof hex !== 'string') return hex;
    const normalized = hex.trim();
    if (!normalized.startsWith('#') || normalized.length !== 7) return normalized;
    return `${normalized}${alphaHex}`;
};

const formatDate = (date) => {
    if (!date) return 'Not set';
    return date.toLocaleString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
};

const STATUS_FILTERS = [
    { key: 'all', label: 'All' },
    { key: STATUS.PENDING, label: 'Pending' },
    { key: STATUS.IN_PROGRESS, label: 'In Progress' },
    { key: STATUS.COMPLETED, label: 'Completed' },
    { key: 'overdue', label: 'Overdue' },
];

const getTimestampValue = (value) => {
    if (!value) return 0;
    if (typeof value.toDate === 'function') {
        try {
            return value.toDate().getTime();
        } catch {
            return 0;
        }
    }
    if (value instanceof Date) return value.getTime();
    if (typeof value === 'number') return value;
    if (typeof value.seconds === 'number') return value.seconds * 1000;
    return 0;
};

const TasksScreen = () => {
    const { theme } = useContext(ThemeContext);
    const screenWidth = Dimensions.get('window').width;
    const scale = screenWidth / 375; 

    const adminUid = auth().currentUser?.uid;

    const [tasks, setTasks] = useState([]);
    const [statusFilter, setStatusFilter] = useState('all');
    const [loading, setLoading] = useState(true);
    const [userNames, setUserNames] = useState({});

    const [requestModalVisible, setRequestModalVisible] = useState(false);
    const [requestType, setRequestType] = useState('Help');
    const [requestDescription, setRequestDescription] = useState('');
    const [recipientRole, setRecipientRole] = useState('superadmin');
    const [userRequests, setUserRequests] = useState([]);
    const [expandedRequestId, setExpandedRequestId] = useState(null);
    const [userRole, setUserRole] = useState('user');


    const bounceValue = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        const bounceAnimation = Animated.loop(
            Animated.sequence([
                Animated.timing(bounceValue, {
                    toValue: -10,
                    duration: 600,
                    easing: Easing.inOut(Easing.ease),
                    useNativeDriver: true,
                }),
                Animated.timing(bounceValue, {
                    toValue: 0,
                    duration: 600,
                    easing: Easing.inOut(Easing.ease),
                    useNativeDriver: true,
                }),
            ])
        );
        bounceAnimation.start();
        return () => {
            bounceAnimation.stop();
        };
    }, [bounceValue]);

    useEffect(() => {
        if (!adminUid) return;
        const unsubUser = firestore()
            .collection('users')
            .doc(adminUid)
            .onSnapshot(doc => {
                if (doc.exists) {
                    const userData = doc.data();
                    const role = userData.role || 'user';
                    setUserRole(role);
                    if (role === 'admin') {
                        setRecipientRole('superadmin');
                    } else if (role === 'user') {
                        setRecipientRole('admin');
                    }
                } else {
                    setUserRole('user');
                }
            });
        return () => unsubUser();
    }, [adminUid]);

    useEffect(() => {
        if (!adminUid) return undefined;
        const unsubscribe = firestore()
            .collection('requests')
            .where('requesterId', '==', adminUid)
            .onSnapshot(
                snapshot => {
                    if (!snapshot) {
                        setUserRequests([]);
                        return;
                    }
                    const data = snapshot.docs
                        .map(doc => ({ requestId: doc.id, ...doc.data() }))
                        .sort((a, b) => getTimestampValue(b.createdAt) - getTimestampValue(a.createdAt));
                    setUserRequests(data);
                },
                error => {
                    console.error('[AdminTasks] failed to fetch requests', error);
                    setUserRequests([]);
                },
            );
        return () => unsubscribe();
    }, [adminUid]);
    useEffect(() => {
        if (!adminUid) {
            setTasks([]);
            setLoading(false);
            return;
        }

        const unsubscribe = firestore()
            .collection('tasks')
            .where('assignedTo', '==', adminUid)
            .onSnapshot(
                async snapshot => {
                    if (!snapshot) {
                        setTasks([]);
                        setLoading(false);
                        return;
                    }
                    const data = snapshot.docs.map(doc => {
                        const taskData = doc.data();
                        return { taskId: doc.id, ...taskData, status: normalizeStatus(taskData.status) };
                    });
                    setTasks(data);

                    const assignerUids = [...new Set(data.map(t => t.assignedBy).filter(Boolean))];
                    if (assignerUids.length > 0) {
                        try {
                            const chunkSize = 10;
                            const namesMap = {};
                            for (let i = 0; i < assignerUids.length; i += chunkSize) {
                                const chunk = assignerUids.slice(i, i + chunkSize);
                                const userDocs = await firestore()
                                    .collection('users')
                                    .where(firestore.FieldPath.documentId(), 'in', chunk)
                                    .get();
                                userDocs.forEach(doc => {
                                    const userData = doc.data();
                                    namesMap[doc.id] = userData.name || userData.email || 'Unknown User';
                                });
                            }
                            setUserNames(prev => ({ ...prev, ...namesMap }));
                        } catch (error) {
                            console.error('Error fetching assigner names:', error);
                        }
                    }
                    setLoading(false);
                },
                () => {
                    Alert.alert('Error', 'Failed to load tasks.');
                    setLoading(false);
                }
            );

        return () => unsubscribe();
    }, [adminUid]);

    // Theme-aware styles
    const coerceDate = (value) => {
        if (!value) return null;
        if (typeof value.toDate === 'function') return value.toDate();
        if (value instanceof Date) return value;
        const parsed = new Date(value);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
    };

    const isTaskOverdue = useCallback((task) => {
        const deadline = coerceDate(task?.deadline);
        if (!deadline) return false;
        return normalizeStatus(task?.status) !== STATUS.COMPLETED && deadline < new Date();
    }, []);

    const filteredTasks = useMemo(() => {
        if (statusFilter === 'all') return tasks;
        if (statusFilter === 'overdue') return tasks.filter(isTaskOverdue);
        return tasks.filter(task => normalizeStatus(task.status) === statusFilter);
    }, [tasks, statusFilter, isTaskOverdue]);

    const sortedTasks = useMemo(() => {
        return [...filteredTasks].sort((a, b) => {
            const aDeadline = coerceDate(a.deadline)?.getTime() || 0;
            const bDeadline = coerceDate(b.deadline)?.getTime() || 0;
            return aDeadline - bDeadline;
        });
    }, [filteredTasks]);

    const styles = useMemo(() => StyleSheet.create({
        container: { flex: 1, padding: 16, backgroundColor: theme.colors.background },
        loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
        taskCard: {
            padding: 16,
            borderWidth: 1,
            borderRadius: 8,
            marginBottom: 12,
            borderLeftWidth: 5,
            elevation: 2,
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.border,
        },
        cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
        taskTitle: { fontSize: 18, fontWeight: 'bold', flex: 1, color: theme.colors.text },
        statusButtons: {
            flexDirection: 'row',
            alignItems: 'center',
            marginTop: 16,
        },
        filterRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 16 },
        filterChip: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 18, borderWidth: 1, marginRight: 8, marginBottom: 8 },
        filterChipText: { fontWeight: '600', fontFamily: 'Poppins', letterSpacing: 0.2 },
        statusButton: {
            flex: 1,
            minHeight: 44,
            marginHorizontal: 5,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1,
            borderColor: theme.colors.border,
            paddingHorizontal: 12,
        },
        statusButtonLabel: {
            fontFamily: 'Poppins',
            fontWeight: '600',
            letterSpacing: 0.2,
            fontSize: 12,
            textTransform: 'none',
        },
        heading: { fontSize: 24, marginBottom: 18, color: theme.colors.text, fontFamily: 'Poppins', fontWeight: '600', letterSpacing: 0.2 },
        floatingButton: {
            position: 'absolute', width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', right: 20, bottom: 100, elevation: 6,
        },
        modalBackground: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', alignItems: 'center' },
        modalContainer: { width: '85%', padding: 20, borderRadius: 12, backgroundColor: theme.colors.card },
        modalTitle: { fontWeight: '600', marginBottom: 16, fontSize: 20, color: theme.colors.text, fontFamily: 'Poppins' },
        input: { borderWidth: 1, borderRadius: 8, padding: 12, borderColor: theme.colors.border, backgroundColor: theme.colors.card, color: theme.colors.text, fontFamily: 'Poppins' },
        modalButton: { paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
        modalButtonText: { color: '#fff', fontWeight: '600', fontFamily: 'Poppins' },
        label: { fontWeight: '600', marginBottom: 6, color: theme.colors.text, fontFamily: 'Poppins' },
        requestTypeContainer: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
        typeButton: { flex: 1, paddingVertical: 10, marginHorizontal: 4, borderRadius: 8, alignItems: 'center' },
        modernModalContainer: { width: '100%', borderRadius: 20, overflow: 'hidden', elevation: 10, backgroundColor: theme.colors.card },
        modernModalTitle: { fontWeight: '600', marginBottom: 12, color: theme.colors.text, fontFamily: 'Poppins', fontSize: 22 },
        separator: { height: 1, marginBottom: 15, backgroundColor: theme.colors.border },
        modernInput: { borderWidth: 1, borderRadius: 10, padding: 12, textAlignVertical: 'top', borderColor: theme.colors.border, backgroundColor: theme.colors.card, color: theme.colors.text, fontFamily: 'Poppins' },
        modernActionModalButton: { paddingVertical: 14, borderRadius: 10, alignItems: 'center', elevation: 2 },
        modernToggleGroup: { flexDirection: 'row', justifyContent: 'space-between', borderRadius: 10, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border },
        modernToggleButton: { flex: 1, flexDirection: 'row', paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
        modernToggleButtonText: { fontWeight: '600', marginLeft: 5, color: theme.colors.text, fontFamily: 'Poppins' },
        modernCategoryButton: { flex: 1, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
        typeButtonText: { fontWeight: '600', color: theme.colors.text, fontFamily: 'Poppins' },
        historyCardContainer: { borderRadius: 10, borderWidth: 1, overflow: 'hidden', borderColor: theme.colors.border },
        requestListItemModern: { flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 15, alignItems: 'stretch' },
        modernStatusStripe: { width: 4, borderRadius: 2, marginRight: 10 },
        requestItemContent: { flex: 1 },
        requestTypeModern: { fontWeight: '700', textTransform: 'capitalize', color: theme.colors.text, fontFamily: 'Poppins' },
        requestFooter: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
        requestDescription: { color: theme.colors.text, fontFamily: 'Poppins' },
        requestDate: { color: theme.colors.textSecondary, fontFamily: 'Poppins' },
        modernStatusBadge: { borderRadius: 20, borderWidth: 1, alignSelf: 'flex-start', paddingVertical: 2, borderColor: theme.colors.border },
        modernStatusText: { fontWeight: '700', textTransform: 'uppercase', color: theme.colors.text, fontFamily: 'Poppins' },
        requestEmptyText: { color: theme.colors.textSecondary, fontFamily: 'Poppins' },
    }), [theme]);
    const handleSubmitRequest = async () => {
        if (!recipientRole) {
            Alert.alert('Select Recipient', 'Please select the recipient for your request.');
            return;
        }
        if (adminUid) {
            const success = await submitRequest(adminUid, requestType, requestDescription, userRole, recipientRole);
            if (success) {
                setRequestModalVisible(false);
                setRequestDescription('');
                setRequestType('Help');
                setRecipientRole(userRole === 'admin' ? 'superadmin' : 'admin');
            }
        }
    };

    const changeStatus = async (task, newStatus) => {
        try {
            await firestore()
                .collection('tasks')
                .doc(task.taskId)
                .update({
                    status: newStatus,
                    updatedAt: firestore.FieldValue.serverTimestamp(),
                });
        } catch {
            Alert.alert('Error', 'Failed to update task status');
        }
    };

    const renderUserRequestItem = ({ item }) => (
        <RequestCard
            request={item}
            theme={theme}
            scale={scale}
            expanded={expandedRequestId === item.requestId}
            onToggle={() =>
                setExpandedRequestId(prev => (prev === item.requestId ? null : item.requestId))
            }
        />
    );

    const activeFilterLabel = useMemo(() => {
        return STATUS_FILTERS.find(f => f.key === statusFilter)?.label || 'All';
    }, [statusFilter]);

    const renderTask = ({ item }) => {
        const assignerName = userNames[item.assignedBy] || 'Admin/Super Admin';
        const deadline = item.deadline?.toDate ? item.deadline.toDate() : null;
        const isOverdue = deadline && deadline < new Date();
        const statusColor = getStatusBorderColor(item.status);
        const highlightColor = isOverdue && normalizeStatus(item.status) !== 'completed' ? theme.colors.danger : statusColor;
        const baseText = theme.colors.text || '#1f2937';
        const inactiveTextColor = baseText.startsWith('#') ? `${baseText}CC` : baseText;

        return (
            <TaskCard
                task={item}
                theme={theme}
                assignerName={assignerName}
                highlightColor={highlightColor}
                renderFooter={({ statusColor }) => (
                    <View style={styles.statusButtons}>
                        {[STATUS.PENDING, STATUS.IN_PROGRESS, STATUS.COMPLETED].map(status => {
                            const isActive = normalizeStatus(item.status) === status;
                            const inactiveBackground = theme.dark ? 'rgba(148,163,184,0.16)' : 'rgba(15,23,42,0.08)';
                            const inactiveBorder = theme.dark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.18)';
                            const activeBackground = withOpacity(statusColor, '26');
                            const activeBorder = withOpacity(statusColor, '4D');
                            const activeText = statusColor;
                            return (
                                <TouchableOpacity
                                    key={status}
                                    style={[
                                        styles.statusButton,
                                        {
                                            backgroundColor: isActive ? activeBackground : inactiveBackground,
                                            borderColor: isActive ? activeBorder : inactiveBorder,
                                        },
                                    ]}
                                    onPress={() => changeStatus(item, status)}
                                >
                                    <Text
                                        style={[
                                            styles.statusButtonLabel,
                                            { color: isActive ? activeText : inactiveTextColor },
                                        ]}
                                        numberOfLines={1}
                                        ellipsizeMode="tail"
                                    >
                                        {statusLabel(status)}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                )}
            />
        );
    };

    if (loading) {
        return (
            <View style={[styles.loadingContainer, { backgroundColor: theme.colors.background }]}>
                <ActivityIndicator size="large" color={theme.colors.primary} />
                <Text style={{ color: theme.colors.text, marginTop: 10 }}>Loading tasks...</Text>
            </View>
        );
    }

    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
            <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
                <Text style={[
                    styles.heading,
                    {
                        color: theme.colors.text,
                        fontFamily: 'Poppins',
                        fontWeight: '600',
                        fontSize: (theme.tokens?.fontSizes?.xl || 24),
                        marginBottom: (theme.tokens?.spacing?.lg || 16),
                    }
                ]}>Your Assigned Tasks</Text>

                <View style={styles.filterRow}>
                    {STATUS_FILTERS.map(filter => {
                        const isActive = statusFilter === filter.key;
                        return (
                            <TouchableOpacity
                                key={filter.key}
                                onPress={() => setStatusFilter(filter.key)}
                                style={[
                                    styles.filterChip,
                                    {
                                        backgroundColor: isActive ? theme.colors.primary : theme.colors.card,
                                        borderColor: isActive ? theme.colors.primary : theme.colors.border,
                                    },
                                ]}
                                accessibilityRole="button"
                                accessibilityState={{ selected: isActive }}
                            >
                                <Text style={[styles.filterChipText, { color: isActive ? '#fff' : theme.colors.text }]}>
                                    {filter.label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>

                <FlatList
                    data={sortedTasks}
                    keyExtractor={item => item.taskId}
                    renderItem={renderTask}
                    contentContainerStyle={{ paddingBottom: (theme.tokens?.spacing?.xxl || 120) }}
                    ListEmptyComponent={(
                        <View style={{ alignItems: 'center', paddingVertical: 40 }}>
                            <Ionicons name="briefcase-outline" size={32} color={theme.colors.border} style={{ marginBottom: 12 }} />
                            <Text style={{ color: theme.colors.text + 'AA', textAlign: 'center' }}>
                                {statusFilter === 'all'
                                    ? 'No tasks assigned to you yet.'
                                    : `No ${activeFilterLabel.toLowerCase()} tasks found.`}
                            </Text>
                        </View>
                    )}
                    ListFooterComponent={<View style={{ height: (theme.tokens?.spacing?.lg || 16) }} />}
                />
            </View>

            <Pressable
                style={[styles.floatingButton, { backgroundColor: theme.colors.primary }]}
                onPress={() => setRequestModalVisible(true)}
            >
                <Ionicons name="receipt-outline" size={26} color="#fff" />
            </Pressable>
            <Modal visible={requestModalVisible} transparent animationType="slide" onRequestClose={() => setRequestModalVisible(false)}>
                <View style={styles.modalBackground}>
                    <View style={[styles.modernModalContainer, { backgroundColor: theme.colors.card, maxHeight: '90%' }]}>
                        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 20 * scale }}>

                            <Text style={[styles.modernModalTitle, { color: theme.colors.text, fontSize: 20 * scale }]}>
                                New Request
                            </Text>
                            <View style={[styles.separator, { backgroundColor: theme.colors.border }]} />

                            <Text style={[styles.label, { color: theme.colors.text, fontSize: 14 * scale }]}>Request To</Text>
                            <View style={[styles.modernToggleGroup, { marginBottom: 15 * scale, borderColor: theme.colors.card }]}>
                                {userRole !== 'admin' && (
                                    <Pressable
                                        onPress={() => setRecipientRole('admin')}
                                        style={[
                                            styles.modernToggleButton,
                                            {
                                                backgroundColor: recipientRole === 'admin' ? theme.colors.primary : theme.colors.background,
                                                borderColor: recipientRole === 'admin' ? theme.colors.primary : 'transparent',
                                                borderRightWidth: recipientRole === 'admin' ? 0 : StyleSheet.hairlineWidth,
                                                borderRightColor: theme.colors.border,
                                            }
                                        ]}
                                    >
                                        <Ionicons name="person-circle-outline" size={16 * scale} color={recipientRole === 'admin' ? '#fff' : theme.colors.text} />
                                        <Text style={[styles.modernToggleButtonText, { color: recipientRole === 'admin' ? '#fff' : theme.colors.text }]}>
                                            Admin
                                        </Text>
                                    </Pressable>
                                )}

                                <Pressable
                                    onPress={() => setRecipientRole('superadmin')}
                                    style={[
                                        styles.modernToggleButton,
                                        {
                                            backgroundColor: recipientRole === 'superadmin' ? theme.colors.primary : theme.colors.background,
                                            borderColor: recipientRole === 'superadmin' ? theme.colors.card : 'transparent',
                                            borderLeftWidth: userRole === 'admin' ? 0 : StyleSheet.hairlineWidth, // Adjust border logic if only one option exists
                                            borderLeftColor: theme.colors.text,
                                        }
                                    ]}
                                >
                                    <Ionicons name="shield-checkmark-outline" size={16 * scale} color={recipientRole === 'superadmin' ? '#fff' : theme.colors.text} />
                                    <Text style={[styles.modernToggleButtonText, { color: recipientRole === 'superadmin' ? '#fff' : theme.colors.text }]}>
                                        SuperAdmin
                                    </Text>
                                </Pressable>
                            </View>

        
                            <Text style={[styles.label, { color: theme.colors.text, fontSize: 14 * scale, marginTop: 12 * scale }]}>Category</Text>
                            <View style={[styles.modernToggleGroup, { borderColor: theme.colors.text }]}>
                                {['Help', 'Item', 'Other'].map((type, index) => (
                                    <Pressable
                                        key={type}
                                        onPress={() => setRequestType(type)}
                                        style={[
                                            styles.modernCategoryButton,
                                            {
                                                backgroundColor: requestType === type ? theme.colors.primary + '10' : theme.colors.background,
                                                borderColor: requestType === type ? theme.colors.primary : 'transparent',
                                                borderRightWidth: index < 2 ? StyleSheet.hairlineWidth : 0,
                                                borderRightColor: theme.colors.card,
                                            }
                                        ]}
                                    >
                                        <Text style={[styles.typeButtonText, { color: requestType === type ? theme.colors.primary : theme.colors.text, fontWeight: requestType === type ? 'bold' : '500' }]}>{type}</Text>
                                    </Pressable>
                                ))}
                            </View>
                            <Text style={[styles.label, { color: theme.colors.text, fontSize: 14 * scale, marginTop: 15 * scale }]}>Description</Text>
                            <TextInput
                                placeholder={`E.g., I need a new monitor due to screen burn-in...`}
                                placeholderTextColor={theme.colors.textSecondary}
                                style={[
                                    styles.modernInput,
                                    {
                                        color: theme.colors.text,
                                        borderColor: theme.colors.text,
                                        backgroundColor: theme.colors.background,
                                        fontSize: 14 * scale,
                                        height: 100 * scale,
                                    },
                                ]}
                                value={requestDescription}
                                onChangeText={setRequestDescription}
                                multiline
                            />

              
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 * scale }}>
                                <Pressable style={[styles.modernActionModalButton, { backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, flex: 1, marginRight: 6 * scale }]} onPress={() => setRequestModalVisible(false)}>
                                    <Text style={[styles.modalButtonText, { fontSize: 14 * scale }]}>Cancel</Text>
                                </Pressable>
                                <Pressable
                                    style={[
                                        styles.modernActionModalButton,
                                        {
                                            backgroundColor: recipientRole && requestDescription.trim() ? theme.colors.primary : (theme.colors.textSecondary + '66'),
                                            flex: 1,
                                            marginLeft: 6 * scale
                                        }
                                    ]}
                                    onPress={handleSubmitRequest}
                                    disabled={!recipientRole || requestDescription.trim() === ''}
                                >
                                    <Text style={[styles.modalButtonText, { fontSize: 14 * scale }]}>Submit Request</Text>
                                </Pressable>
                            </View>

                            <Text style={[styles.modernModalTitle, { color: theme.colors.text, fontSize: 20 * scale, marginTop: 30 * scale, marginBottom: 10 * scale }]}>
                                My Previous Requests
                            </Text>

                            <View style={[styles.historyCardContainer, { backgroundColor: theme.colors.background, borderColor: theme.colors.border }]}>
                                {userRequests.length > 0 ? (
                                    <FlatList
                                        data={userRequests}
                                        renderItem={renderUserRequestItem}
                                        keyExtractor={(item) => item.requestId}
                                        scrollEnabled={false}
                                    />
                                ) : (
                                    <Text style={[styles.requestEmptyText, { color: theme.colors.text, fontSize: 14 * scale, textAlign: 'center', marginVertical: 15 * scale }]}>
                                        You haven't submitted any requests yet.
                                    </Text>
                                )}
                            </View>

                            <View style={{ height: 20 * scale }} />
                        </ScrollView>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
};

export default TasksScreen;

const styles = StyleSheet.create({
    container: { flex: 1, padding: 16 },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    taskCard: {
        padding: 16,
        borderWidth: 1,
        borderRadius: 8,
        marginBottom: 12,
        borderLeftWidth: 5,
        elevation: 2,
    },
    cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    taskTitle: { fontSize: 18, fontWeight: 'bold', flex: 1 },
    statusButtons: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
    statusButton: { flex: 1, paddingVertical: 6, marginHorizontal: 4, borderRadius: 4, alignItems: 'center' },
    heading: { fontSize: 24, marginBottom: 16, fontFamily: 'Poppins', fontWeight: '600' },
    floatingButton: {
        position: 'absolute',
        width: 60,
        height: 60,
        borderRadius: 30,
        alignItems: 'center',
        justifyContent: 'center',
        right: 20,
        bottom: 100,
        elevation: 6,
    },
    modalBackground: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', alignItems: 'center' },
    modalContainer: { width: '85%', padding: 20, borderRadius: 12 }, // Keeping old for simplicity, but not used in JSX
    modalTitle: { fontWeight: 'bold', marginBottom: 12, fontSize: 18 }, // Keeping old for simplicity, but not used in JSX
    input: { borderWidth: 1, borderRadius: 8, padding: 10 },
    modalButton: { paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
    modalButtonText: { color: '#fff', fontWeight: 'bold' },
    label: { fontWeight: '600', marginBottom: 6 },
    requestTypeContainer: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
    typeButton: { flex: 1, paddingVertical: 10, marginHorizontal: 4, borderRadius: 8, alignItems: 'center' },

    // --- NEW/MODERN STYLES COPIED FROM SOURCE SCREEN ---

    modernModalContainer: {
        width: '100%', // Using 90% width
        borderRadius: 20,
        overflow: 'hidden',
        elevation: 10,
    },
    modernModalTitle: {
        fontWeight: '600',
        fontFamily: 'Poppins',
        marginBottom: 8,
        fontSize: 20,
    },
    separator: {
        height: 1,
        marginBottom: 15,
    },
    modernInput: {
        borderWidth: 1,
        borderRadius: 10,
        padding: 12,
        textAlignVertical: 'top',
        fontFamily: 'Poppins',
    },
    modernActionModalButton: {
        paddingVertical: 14,
        borderRadius: 10,
        alignItems: 'center',
        elevation: 2,
    },
    modernToggleGroup: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        borderRadius: 10,
        overflow: 'hidden',
        borderWidth: StyleSheet.hairlineWidth,
    },
    modernToggleButton: {
        flex: 1,
        flexDirection: 'row',
        paddingVertical: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    modernToggleButtonText: {
        fontWeight: '600',
        fontFamily: 'Poppins',
        marginLeft: 5,
    },
    modernCategoryButton: {
        flex: 1,
        paddingVertical: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    typeButtonText: {
        fontWeight: '600',
        fontFamily: 'Poppins',
    },
    historyCardContainer: {
        borderRadius: 10,
        borderWidth: 1,
        overflow: 'hidden',
    },
    requestListItemModern: {
        flexDirection: 'row',
        paddingVertical: 12,
        paddingHorizontal: 15,
        alignItems: 'stretch',
    },
    modernStatusStripe: {
        width: 4,
        borderRadius: 2,
        marginRight: 10,
    },
    requestItemContent: {
        flex: 1,
    },
    requestTypeModern: {
        fontWeight: 'bold',
        textTransform: 'capitalize',
        fontFamily: 'Poppins',
    },
    requestFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 8,
    },
    requestDescription: {
        fontFamily: 'Poppins',
    },
    requestDate: {
        fontFamily: 'Poppins',
    },
    modernStatusBadge: {
        borderRadius: 20,
        borderWidth: 1,
        alignSelf: 'flex-start',
        paddingVertical: 2,
    },
    modernStatusText: {
        fontWeight: '700',
        textTransform: 'uppercase',
        fontFamily: 'Poppins',
    },
    requestEmptyText: {
        fontFamily: 'Poppins',
    },
});









