import React, { useCallback, useContext, useEffect, useState, useMemo } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { View, Text, ActivityIndicator, StyleSheet, Pressable, Alert, Dimensions, Modal, FlatList, Platform, ScrollView, TextInput, PermissionsAndroid } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import firestore from '@react-native-firebase/firestore';
import auth from '@react-native-firebase/auth';
import { ThemeContext } from '../../context/ThemeContext';
import DashboardCharts from './DashBoardCharts';
import { STATUS, normalizeStatus, statusLabel } from '../../utils/statusUtils';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import RNFS from 'react-native-fs';
import { Buffer } from 'buffer';
import RequestCard from '../../components/requests/RequestCard';
import FileViewer from 'react-native-file-viewer';
import { saveAndOpenReport } from '../../utils/reportHelper';

const resolveWritablePath = async (fileName) => {
  if (Platform.OS === 'android') {
    const downloadsDir = RNFS.DownloadDirectoryPath || RNFS.DocumentDirectoryPath;
    if (Platform.Version >= 33) {
      return { path: `${downloadsDir}/${fileName}`, usedFallback: false };
    }
    try {
      const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE);
      if (granted === PermissionsAndroid.RESULTS.GRANTED) {
        return { path: `${downloadsDir}/${fileName}`, usedFallback: false };
      }
    } catch (error) {
      console.error('[Dashboard] storage permission error', error);
    }
    return { path: `${RNFS.DocumentDirectoryPath}/${fileName}`, usedFallback: true };
  }
  return { path: `${RNFS.DocumentDirectoryPath}/${fileName}`, usedFallback: false };
};

const DashboardScreen = () => {
  const { theme } = useContext(ThemeContext);
  const [admins, setAdmins] = useState([]);
  const [users, setUsers] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listModal, setListModal] = useState({ visible: false, type: null });
  const [taskStatusFilter, setTaskStatusFilter] = useState('all');
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [userSummaryModal, setUserSummaryModal] = useState({ visible: false, person: null, mode: 'user' });
  const [downloadingUserId, setDownloadingUserId] = useState(null);
  const [directorySearch, setDirectorySearch] = useState('');
  const [requestsModalVisible, setRequestsModalVisible] = useState(false);
  const [requests, setRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(true);
  const [expandedRequestId, setExpandedRequestId] = useState(null);
  const [statusActionContext, setStatusActionContext] = useState({ visible: false, request: null, status: null });
  const [statusRemark, setStatusRemark] = useState('');
  const currentSuperAdminId = auth().currentUser?.uid || null;

  const getOwnerId = (person) => person?.uid || person?.id || null;

  const toJsDate = (value) => {
    if (!value) return null;
    if (typeof value.toDate === 'function') {
      try {
        return value.toDate();
      } catch {
        return null;
      }
    }
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  };

  const hoursBetween = (start, end) => {
    if (!start || !end) return null;
    const diff = end.getTime() - start.getTime();
    return diff > 0 ? diff / (1000 * 60 * 60) : null;
  };

  const formatDurationDisplay = (hours) => {
    if (hours === null || hours === undefined || Number.isNaN(hours)) {
      return '—';
    }
    const totalMinutes = Math.round(hours * 60);
    if (totalMinutes <= 0) return '<1 min';
    const days = Math.floor(totalMinutes / (60 * 24));
    const remainder = totalMinutes - days * 60 * 24;
    const hrs = Math.floor(remainder / 60);
    const mins = remainder - hrs * 60;
    const parts = [];
    if (days) parts.push(`${days}d`);
    if (hrs) parts.push(`${hrs}h`);
    if (mins && parts.length < 2) parts.push(`${mins}m`);
    return parts.length ? parts.join(' ') : '<1 min';
  };

  const formatPercentDisplay = (value) => {
    if (value === null || value === undefined || Number.isNaN(value)) {
      return '—';
    }
    return `${(value * 100).toFixed(1)}%`;
  };

  const formatDateDisplay = (date) => {
    if (!date) return 'N/A';
    try {
      return date.toLocaleDateString();
    } catch {
      return 'N/A';
    }
  };

  const formatDateTimeDisplay = (date) => {
    if (!date) return 'N/A';
    try {
      return date.toLocaleString();
    } catch {
      return 'N/A';
    }
  };

  const cardWidth = useMemo(() => {
    const totalWidth = Dimensions.get('window').width;
    const horizontalPadding = 32;
    const gap = 12;
    return (totalWidth - horizontalPadding - gap) / 2;
  }, []);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
        header: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
        headerTitle: { fontSize: 22, fontWeight: '700' },
        cardsGrid: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: 12,
          paddingHorizontal: 16,
          paddingBottom: 16,
        },
        infoCard: {
          width: cardWidth,
          borderRadius: 18,
          paddingVertical: 18,
          paddingHorizontal: 16,
          borderWidth: 1,
          flexDirection: 'column',
          justifyContent: 'space-between',
          shadowOpacity: 0.12,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 8 },
          elevation: 5,
          marginBottom: 12,
        },
        infoHeader: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 12,
        },
        infoIconWrap: {
          width: 36,
          height: 36,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(255,255,255,0.18)',
        },
        infoTitle: { fontSize: 16, fontWeight: '700' },
        infoMetric: { fontSize: 26, fontWeight: '700' },
        infoCaption: { fontSize: 12, opacity: 0.7 },
        modalBackdrop: {
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: 'rgba(0,0,0,0.45)',
          padding: 18,
        },
        modalContent: {
          width: '100%',
          maxWidth: 600,
          maxHeight: '90%',
          borderRadius: 20,
          borderWidth: 1,
          padding: 20,
          shadowOpacity: 0.25,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 8 },
          elevation: 8,
        },
        modalTitle: {
          fontSize: 18,
          fontWeight: '700',
          marginBottom: 12,
        },
        statusChipRow: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          marginBottom: 12,
          gap: 8,
        },
        statusChip: {
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: 14,
          borderWidth: 1,
        },
        taskRow: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: 10,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: '#00000012',
        },
        taskTitle: {
          fontWeight: '600',
          fontSize: 15,
          marginBottom: 4,
        },
        taskMetaRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        },
        taskMeta: {
          fontSize: 12,
        },
        userListItem: {
          paddingVertical: 12,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: '#00000012',
        },
        userRow: {
          flexDirection: 'row',
          alignItems: 'center',
        },
        userName: {
          fontWeight: '600',
          fontSize: 15,
        },
        userMeta: {
          fontSize: 12,
        },
        userActionRow: {
          flexDirection: 'row',
          alignItems: 'center',
          marginTop: 12,
        },
        userActionButton: {
          flex: 1,
          paddingVertical: 10,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: '#00000022',
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: 12,
        },
        userActionButtonSecondary: {
          marginLeft: 12,
          marginRight: 0,
          borderWidth: 0,
        },
        userActionButtonText: {
          fontSize: 13,
          fontWeight: '600',
        },
        summaryModal: {
          width: '90%',
          maxWidth: 600,
          maxHeight: '90%',
          borderRadius: 20,
          borderWidth: 1,
          padding: 20,
          overflow: 'hidden',
        },
        summaryTitle: {
          fontSize: 20,
          fontWeight: '700',
        },
        summarySubtitle: {
          fontSize: 13,
          marginBottom: 12,
        },
        summaryContextChip: {
          alignSelf: 'flex-start',
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 12,
          fontSize: 11,
          fontWeight: '600',
          textTransform: 'uppercase',
          letterSpacing: 0.4,
          marginBottom: 10,
        },
        summaryGrid: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          marginBottom: 16,
        },
        summaryTile: {
          width: '48%',
          borderRadius: 14,
          paddingVertical: 12,
          paddingHorizontal: 14,
          marginBottom: 12,
        },
        summaryTileLabel: {
          fontSize: 11,
          fontWeight: '600',
          letterSpacing: 0.3,
          textTransform: 'uppercase',
          marginBottom: 6,
        },
        summaryTileValue: {
          fontSize: 16,
          fontWeight: '700',
        },
        summarySection: {
          marginBottom: 16,
        },
        summarySectionTitle: {
          fontSize: 15,
          fontWeight: '600',
          marginBottom: 8,
        },
        summaryStatusRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          paddingVertical: 6,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: '#00000012',
        },
        summaryStatusLabel: {
          fontSize: 13,
          fontWeight: '500',
        },
        summaryStatusValue: {
          fontSize: 13,
          fontWeight: '600',
        },
        summaryListItem: {
          fontSize: 12,
          marginBottom: 6,
        },
        summaryEmptyText: {
          fontSize: 12,
        },
        directorySearchInput: {
          height: 42,
          borderRadius: 12,
          borderWidth: 1,
          paddingHorizontal: 14,
          marginBottom: 12,
        },
        closeButton: {
          marginTop: 16,
          alignSelf: 'stretch',
          borderRadius: 14,
          paddingVertical: 12,
          alignItems: 'center',
          justifyContent: 'center',
        },
        closeButtonText: {
          color: '#fff',
          fontWeight: '600',
          fontSize: 15,
        },
        requestFabContainer: { position: 'absolute', bottom: 80, right: 20 },
        requestFab: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 16,
          paddingVertical: 10,
          borderRadius: 18,
          elevation: 4,
          shadowColor: '#000',
          shadowOpacity: 0.2,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 4 },
        },
        requestBadge: {
          marginLeft: 8,
          backgroundColor: '#ef4444',
          width: 22,
          height: 22,
          borderRadius: 11,
          alignItems: 'center',
          justifyContent: 'center',
        },
        requestBadgeText: { color: '#fff', fontWeight: '700', fontSize: 12 },
        requestModal: {
          width: '92%',
          maxWidth: 420,
          borderRadius: 18,
          padding: 16,
          borderWidth: 1,
        },
        requestModalCloseIcon: { position: 'absolute', top: 12, right: 12, zIndex: 2 },
        requestStatusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
        requestStatusChip: {
          paddingVertical: 6,
          paddingHorizontal: 12,
          borderRadius: 20,
          borderWidth: 1,
        },
        remarkModal: { width: '90%', maxWidth: 420, borderRadius: 16, padding: 16 },
        remarkInput: { borderWidth: 1, borderRadius: 12, padding: 12, minHeight: 80, textAlignVertical: 'top' },
        remarkActionRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginTop: 16 },
        remarkButton: { flex: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
      }),
    [cardWidth]
  );

  useEffect(() => {
    const unsubAdmins = firestore()
      .collection('users')
      .where('role', '==', 'admin')
      .onSnapshot(snapshot => {
        setAdmins(snapshot.docs.map(d => ({ uid: d.id, ...d.data() })));
      });

    const unsubUsers = firestore()
      .collection('users')
      .where('role', '==', 'user')
      .onSnapshot(snapshot => {
        setUsers(snapshot.docs.map(d => ({ uid: d.id, ...d.data() })));
      });

    const unsubTasks = firestore()
      .collection('tasks')
      .onSnapshot(snapshot => {
        setTasks(snapshot.docs.map(d => ({ taskId: d.id, ...d.data() })));
        setLoading(false);
      });

    return () => {
      unsubAdmins();
      unsubUsers();
      unsubTasks();
    };
  }, []);

  useEffect(() => {
    if (listModal.visible) {
      setUserSummaryModal({ visible: false, person: null, mode: 'user' });
      setDirectorySearch('');
    }
  }, [listModal.type, listModal.visible]);

  useEffect(() => {
    if (!currentSuperAdminId) return;
    setLoadingRequests(true);
    const unsubscribe = firestore()
      .collection('requests')
      .where('recipientRole', '==', 'superadmin')
      .onSnapshot(
        snapshot => {
          const docs = snapshot?.docs || [];
          const data = docs
            .map(doc => ({ requestId: doc.id, ...doc.data() }))
            .filter(req => !req.recipientId || req.recipientId === currentSuperAdminId)
            .sort((a, b) => {
              const timeA = a.createdAt?.toDate?.()?.getTime() || 0;
              const timeB = b.createdAt?.toDate?.()?.getTime() || 0;
              return timeB - timeA;
            });
          setRequests(data);
          setLoadingRequests(false);
        },
        () => setLoadingRequests(false),
      );
    return () => unsubscribe();
  }, [currentSuperAdminId]);

  const statusCounts = useMemo(() => {
    const counts = {
      [STATUS.PENDING]: 0,
      [STATUS.IN_PROGRESS]: 0,
      [STATUS.COMPLETED]: 0,
      [STATUS.REJECTED]: 0,
      overdue: 0,
    };
    tasks.forEach(task => {
      const normalized = normalizeStatus(task.status);
      if (counts[normalized] !== undefined) counts[normalized] += 1;
      const deadline = task.deadline?.toDate?.() || task.deadline;
      if (deadline) {
        const due = new Date(deadline);
        if (due < new Date() && normalized !== STATUS.COMPLETED) {
          counts.overdue += 1;
        }
      }
    });
    return counts;
  }, [tasks]);

  const handleDownloadPress = useCallback(async () => {
    if (downloadingReport) return;
    try {
      setDownloadingReport(true);

      let pdfBase64;
      try {
        pdfBase64 = await generateDashboardReport({
          admins,
          users,
          tasks,
          statusCounts,
        });
      } catch (genError) {
        console.error('Generation Error:', genError);
        Alert.alert('Generation Error', 'Failed to create PDF data.');
        setDownloadingReport(false);
        return;
      }

      const fileName = `super-admin-report-${Date.now()}.pdf`;
      const { success } = await saveAndOpenReport(fileName, pdfBase64);

      if (!success) {
        // Helper already alerted specific error
      }
    } catch (error) {
      console.error('[Dashboard] Unknown error', error);
      Alert.alert('Error', 'An unexpected error occurred.');
    } finally {
      setDownloadingReport(false);
    }
  }, [admins, downloadingReport, statusCounts, tasks, users]);

  const updateRequestStatus = useCallback(async (requestId, newStatus, remarkText = '') => {
    if (!requestId) return;
    try {
      const updates = {
        status: newStatus,
        updatedAt: firestore.FieldValue.serverTimestamp(),
      };
      const trimmedRemark = remarkText.trim();
      if (trimmedRemark) {
        updates.remarks = firestore.FieldValue.arrayUnion({
          id: `${requestId}-remark-${Date.now()}`,
          text: trimmedRemark,
          authorId: currentSuperAdminId || 'superadmin',
          authorRole: 'superadmin',
          createdAt: new Date(),
        });
      }
      await firestore().collection('requests').doc(requestId).update(updates);
    } catch (error) {
      Alert.alert('Error', 'Failed to update request status.');
      console.error(error);
    }
  }, [currentSuperAdminId]);

  const actionableRequests = useMemo(() => {
    return requests.filter(req => {
      const status = (req.status || '').toLowerCase();
      if (req.recipientId && req.recipientId !== currentSuperAdminId) return false;
      return status === 'new' || status === 'pending';
    });
  }, [requests, currentSuperAdminId]);

  const newRequestCount = actionableRequests.filter(req => (req.status || '').toLowerCase() === 'new').length;

  const openStatusModal = (request, status) => {
    setStatusRemark('');
    setStatusActionContext({ visible: true, request, status });
  };

  const closeStatusModal = () => {
    setStatusRemark('');
    setStatusActionContext({ visible: false, request: null, status: null });
  };

  const handleStatusConfirm = () => {
    if (!statusActionContext.request || !statusActionContext.status) {
      closeStatusModal();
      return;
    }
    updateRequestStatus(statusActionContext.request.requestId, statusActionContext.status, statusRemark);
    closeStatusModal();
  };

  const infoCards = useMemo(
    () => [
      { key: 'users', label: 'Users', metric: users.length, icon: 'people-outline', background: '#6366f1', onPress: () => setListModal({ visible: true, type: 'users' }) },
      { key: 'admins', label: 'Admins', metric: admins.length, icon: 'shield-checkmark-outline', background: '#0ea5e9', onPress: () => setListModal({ visible: true, type: 'admins' }) },
      { key: 'tasks', label: 'Tasks', metric: tasks.length, icon: 'checkmark-done-outline', background: '#16a34a', onPress: () => setListModal({ visible: true, type: 'tasks' }) },
      { key: 'download', label: 'Download', metric: 'Reports', caption: 'Tap to export', icon: 'download-outline', background: '#f97316', onPress: handleDownloadPress, metricDisplay: 'Reports' },
    ],
    [users.length, admins.length, tasks.length, handleDownloadPress]
  );

  const ownerDirectory = useMemo(() => [...users, ...admins], [users, admins]);

  const ownerMap = useMemo(() => {
    const map = new Map();
    ownerDirectory.forEach(person => {
      const ownerId = getOwnerId(person);
      if (ownerId) {
        map.set(ownerId, person);
      }
    });
    return map;
  }, [ownerDirectory]);

  const normalizedTasks = useMemo(() => {
    return tasks.map((task, index) => {
      const assignedTo =
        task.assignedTo ||
        task.ownerId ||
        task.assigneeId ||
        task.userId ||
        task.uid ||
        null;
      const assignedBy = task.assignedBy || null;
      const assigneePerson = assignedTo ? ownerMap.get(assignedTo) : null;
      const assignerPerson = assignedBy ? ownerMap.get(assignedBy) : null;
      const assignedToName = assigneePerson?.name || assigneePerson?.displayName || assigneePerson?.email || assignedTo || 'Unassigned';
      const assignedByName = assignerPerson?.name || assignerPerson?.displayName || assignerPerson?.email || assignedBy || 'Unknown';
      const createdAt = toJsDate(task.createdAt);
      const updatedAt = toJsDate(task.updatedAt);
      const deadline = toJsDate(task.deadline);
      const normalizedStatus = normalizeStatus(task.status);
      const priorityRaw = task.priority ? String(task.priority).trim() : '';
      const priority = priorityRaw || 'Medium';
      const isCompleted = normalizedStatus === STATUS.COMPLETED;
      const now = new Date();
      const isOverdue =
        !!deadline &&
        ((!isCompleted && deadline < now) ||
          (isCompleted && updatedAt && updatedAt > deadline));

      return {
        id: task.id || task.taskId || task.uid || `task-${index}`,
        title: task.title || 'Untitled',
        description: task.description || '',
        assignedTo,
        assignedBy,
        assignedToName,
        assignedByName,
        status: normalizedStatus,
        statusLabel: statusLabel(normalizedStatus),
        createdAt,
        updatedAt,
        deadline,
        priority,
        isOverdue,
        raw: task,
      };
    });
  }, [tasks, ownerMap]);

  const createEmptyMetricsBucket = useCallback((ownerId, personOverride = null) => {
    const person = personOverride || (ownerId ? ownerMap.get(ownerId) : null);
    const fallbackName = person?.name || person?.displayName || person?.email || ownerId || 'Unknown';
    return {
      ownerId,
      owner: person || null,
      ownerName: fallbackName,
      ownerEmail: person?.email || 'Not provided',
      tasks: [],
      total: 0,
      completed: 0,
      overdue: 0,
      onTime: 0,
      statusCounts: {
        [STATUS.PENDING]: 0,
        [STATUS.IN_PROGRESS]: 0,
        [STATUS.COMPLETED]: 0,
        [STATUS.REJECTED]: 0,
      },
      completedDurations: [],
      recentActivity: [],
      overdueTasks: [],
      completionRate: 0,
      overdueRate: 0,
      onTimeRate: 0,
      avgCompletionHours: null,
      medianCompletionHours: null,
      percentile90CompletionHours: null,
    };
  }, [ownerMap]);

  const finalizeMetricsBuckets = (map) => {
    Object.values(map).forEach(bucket => {
      bucket.completionRate = bucket.total ? bucket.completed / bucket.total : 0;
      bucket.overdueRate = bucket.total ? bucket.overdue / bucket.total : 0;
      bucket.onTimeRate = bucket.completed ? bucket.onTime / bucket.completed : 0;

      const durations = bucket.completedDurations;
      if (durations.length) {
        const sum = durations.reduce((acc, value) => acc + value, 0);
        bucket.avgCompletionHours = sum / durations.length;
        const sortedDurations = [...durations].sort((a, b) => a - b);
        const mid = (sortedDurations.length - 1) * 0.5;
        const lower = Math.floor(mid);
        const upper = Math.ceil(mid);
        bucket.medianCompletionHours =
          lower === upper
            ? sortedDurations[lower]
            : sortedDurations[lower] + (sortedDurations[upper] - sortedDurations[lower]) * (mid - lower);
        const pctIndex = (sortedDurations.length - 1) * 0.9;
        const pctLower = Math.floor(pctIndex);
        const pctUpper = Math.ceil(pctIndex);
        bucket.percentile90CompletionHours =
          pctLower === pctUpper
            ? sortedDurations[pctLower]
            : sortedDurations[pctLower] +
            (sortedDurations[pctUpper] - sortedDurations[pctLower]) * (pctIndex - pctLower);
      }

      bucket.recentActivity = [...bucket.tasks]
        .filter(task => task.updatedAt || task.createdAt)
        .sort((a, b) => {
          const aTime = (a.updatedAt || a.createdAt || new Date(0)).getTime();
          const bTime = (b.updatedAt || b.createdAt || new Date(0)).getTime();
          return bTime - aTime;
        })
        .slice(0, 6);


      bucket.overdueTasks = bucket.tasks
        .filter(task => task.isOverdue)
        .sort((a, b) => {
          const aDeadline = a.deadline ? a.deadline.getTime() : Number.MAX_SAFE_INTEGER;
          const bDeadline = b.deadline ? b.deadline.getTime() : Number.MAX_SAFE_INTEGER;
          return aDeadline - bDeadline;
        })
        .slice(0, 6);

      // --- Intelligence: Badges, Focus, Stagnation ---
      const now = new Date();
      const threeDaysMs = 3 * 24 * 60 * 60 * 1000;

      // 1. Efficiency Badge
      let badge = { label: 'Member', icon: 'person-outline', color: '#666' };
      if (bucket.total >= 5) {
        if (bucket.completionRate >= 0.9 && bucket.overdueRate < 0.05) {
          badge = { label: 'Elite', icon: 'trophy', color: '#FFD700' };
        } else if (bucket.completionRate >= 0.75) {
          badge = { label: 'Reliable', icon: 'star', color: '#4CAF50' };
        } else if (bucket.overdueRate > 0.2) {
          badge = { label: 'Needs Support', icon: 'alert-circle', color: '#F44336' };
        }
        // "Firefighter" check: mostly doing Critical tasks
        const criticalCount = bucket.tasks.filter(t => (t.priority || '').toLowerCase() === 'critical').length;
        if (criticalCount / bucket.total > 0.5) {
          badge = { label: 'Firefighter', icon: 'flame', color: '#FF5722' };
        }
      } else if (bucket.total > 0 && bucket.total < 5) {
        badge = { label: 'New Bee', icon: 'leaf', color: '#8BC34A' };
      }
      bucket.efficiencyBadge = badge;

      // 2. Work Focus
      const priorityCounts = bucket.tasks.reduce((acc, t) => {
        const p = (t.priority || 'Medium').toLowerCase();
        acc[p] = (acc[p] || 0) + 1;
        return acc;
      }, {});
      const criticalRatio = (priorityCounts['critical'] || 0) / (bucket.total || 1);
      const lowRatio = (priorityCounts['low'] || 0) / (bucket.total || 1);

      let workFocus = 'Balanced';
      if (criticalRatio > 0.3) workFocus = 'Critical Lead';
      else if (lowRatio > 0.5) workFocus = 'Maintenance';
      bucket.workFocus = workFocus;

      // 3. Stagnation Alert (In Progress > 3 days untouched)
      const stagnantTasks = bucket.tasks.filter(t =>
        t.status === STATUS.IN_PROGRESS &&
        t.updatedAt &&
        (now - t.updatedAt > threeDaysMs)
      );
      bucket.stagnationCount = stagnantTasks.length;
    });

    return map;
  };

  const metricsByOwner = useMemo(() => {
    const map = {};

    const ensureBucket = (ownerId, personOverride) => {
      if (!ownerId) return null;
      if (!map[ownerId]) {
        map[ownerId] = createEmptyMetricsBucket(ownerId, personOverride);
      }
      return map[ownerId];
    };

    normalizedTasks.forEach(task => {
      const ownerId = task.assignedTo;
      if (!ownerId) return;
      const bucket = ensureBucket(ownerId);
      if (!bucket) return;
      bucket.tasks.push(task);
      bucket.total += 1;
      bucket.statusCounts[task.status] = (bucket.statusCounts[task.status] || 0) + 1;
      if (task.status === STATUS.COMPLETED) {
        bucket.completed += 1;
        const duration = hoursBetween(task.createdAt, task.updatedAt);
        if (duration !== null) {
          bucket.completedDurations.push(duration);
        }
        if (task.deadline && task.updatedAt && task.updatedAt <= task.deadline) {
          bucket.onTime += 1;
        }
      }
      if (task.isOverdue) {
        bucket.overdue += 1;
      }
    });

    ownerDirectory.forEach(person => {
      const ownerId = getOwnerId(person);
      if (!ownerId) return;
      ensureBucket(ownerId, person);
    });

    return finalizeMetricsBuckets(map);
  }, [normalizedTasks, ownerDirectory, createEmptyMetricsBucket]);

  const metricsByAssigner = useMemo(() => {
    const map = {};

    const ensureBucket = (ownerId, personOverride) => {
      if (!ownerId) return null;
      if (!map[ownerId]) {
        map[ownerId] = createEmptyMetricsBucket(ownerId, personOverride);
      }
      return map[ownerId];
    };

    normalizedTasks.forEach(task => {
      const assignerId = task.assignedBy;
      if (!assignerId) return;
      const bucket = ensureBucket(assignerId);
      if (!bucket) return;
      bucket.tasks.push(task);
      bucket.total += 1;
      bucket.statusCounts[task.status] = (bucket.statusCounts[task.status] || 0) + 1;
      if (task.status === STATUS.COMPLETED) {
        bucket.completed += 1;
        const duration = hoursBetween(task.createdAt, task.updatedAt);
        if (duration !== null) {
          bucket.completedDurations.push(duration);
        }
        if (task.deadline && task.updatedAt && task.updatedAt <= task.deadline) {
          bucket.onTime += 1;
        }
      }
      if (task.isOverdue) {
        bucket.overdue += 1;
      }
    });

    admins.forEach(person => {
      const ownerId = getOwnerId(person);
      if (!ownerId) return;
      ensureBucket(ownerId, person);
    });

    return finalizeMetricsBuckets(map);
  }, [normalizedTasks, admins, createEmptyMetricsBucket]);

  const getMetricsForPerson = (person, mode = 'user') => {
    if (!person) {
      return createEmptyMetricsBucket(null, null);
    }
    const ownerId = getOwnerId(person);
    if (!ownerId) {
      return createEmptyMetricsBucket(null, person);
    }
    const map = mode === 'admin' ? metricsByAssigner : metricsByOwner;
    return map[ownerId] || createEmptyMetricsBucket(ownerId, person);
  };

  const handleViewPersonSummary = (person, mode = 'user') => {
    setUserSummaryModal({ visible: true, person, mode });
  };

  const closePersonSummary = () => {
    setUserSummaryModal({ visible: false, person: null, mode: 'user' });
  };

  const handleDownloadPersonSummary = async (person, mode = 'user') => {
    const ownerId = getOwnerId(person);
    if (!ownerId) {
      Alert.alert('Unavailable', 'Unable to identify this user.');
      return;
    }
    const metrics = getMetricsForPerson(person, mode);
    const downloadKey = `${mode}:${ownerId}`;
    setDownloadingUserId(downloadKey);
    try {
      const pdfBase64 = await generateUserSummaryReport({
        person,
        metrics,
        mode,
      });
      const safeName = (person.name || person.displayName || person.email || 'user')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const fileName = `user-summary-${safeName || 'user'}-${Date.now()}.pdf`;
      await saveAndOpenReport(fileName, pdfBase64);
      Alert.alert('Report Ready', 'Opening summary report...');
    } catch (error) {
      console.error('[Dashboard] user summary download error', error);
      Alert.alert('Error', 'Unable to generate user summary. Please try again.');
    } finally {
      setDownloadingUserId(null);
    }
  };

  const renderPersonSummaryModal = () => {
    if (!userSummaryModal.visible || !userSummaryModal.person) {
      return null;
    }
    const { person, mode } = userSummaryModal;
    const isAdminContext = mode === 'admin';
    const metrics = getMetricsForPerson(person, mode);
    const statusCounts = metrics.statusCounts || {};
    const overdueCount = metrics.overdue || 0;
    const summaryLabels = isAdminContext
      ? {
        total: 'Total Assigned',
        completed: 'Completed',
        overdue: 'Overdue Assignments',
        completionRate: 'Completion Rate',
        onTimeRate: 'On-Time Rate',
        avgCompletion: 'Avg Completion',
        medianCompletion: 'Median Completion',
        p90Completion: 'P90 Completion',
      }
      : {
        total: 'Total Tasks',
        completed: 'Completed',
        overdue: 'Overdue Tasks',
        completionRate: 'Completion Rate',
        onTimeRate: 'On-Time Rate',
        avgCompletion: 'Avg Completion',
        medianCompletion: 'Median Completion',
        p90Completion: 'P90 Completion',
      };
    const summaryStats = [
      { label: summaryLabels.total, value: metrics.total ?? 0 },
      { label: summaryLabels.completed, value: metrics.completed ?? 0 },
      { label: summaryLabels.overdue, value: overdueCount },
      { label: summaryLabels.completionRate, value: formatPercentDisplay(metrics.completionRate) },
      { label: summaryLabels.onTimeRate, value: formatPercentDisplay(metrics.onTimeRate) },
      { label: summaryLabels.avgCompletion, value: formatDurationDisplay(metrics.avgCompletionHours) },
      { label: summaryLabels.medianCompletion, value: formatDurationDisplay(metrics.medianCompletionHours) },
      { label: summaryLabels.p90Completion, value: formatDurationDisplay(metrics.percentile90CompletionHours) },
    ];

    const statusOrder = [STATUS.PENDING, STATUS.IN_PROGRESS, STATUS.COMPLETED, STATUS.REJECTED];
    const statusBreakdown = statusOrder.map(status => ({
      key: status,
      label: statusLabel(status),
      value: statusCounts[status] || 0,
    }));
    statusBreakdown.push({
      key: 'overdue',
      label: isAdminContext ? 'Overdue Assignments' : 'Overdue',
      value: overdueCount,
    });

    const recentActivity = metrics.recentActivity || [];
    const overdueTasks = metrics.overdueTasks || [];
    const topTasks = metrics.tasks.slice(0, 8);
    const contextChipLabel = isAdminContext ? 'Admin Assignments' : 'User Tasks';
    const overdueTitle = isAdminContext ? 'Overdue Assignments' : 'Overdue Focus';
    const recentTitle = isAdminContext ? 'Recent Assignment Activity' : 'Recent Activity';
    const tasksSectionTitle = isAdminContext ? 'Assigned Tasks' : 'Task Snapshot';
    const emptyRecentMessage = isAdminContext ? 'No recent assignments recorded.' : 'No recent activity recorded.';
    const emptyOverdueMessage = isAdminContext ? 'No overdue assignments at the moment.' : 'No overdue tasks at the moment.';
    const emptyTasksMessage = isAdminContext ? 'No assignments available.' : 'No tasks available.';

    const getPersonDisplayName = (ownerId) => {
      if (!ownerId) return 'Unassigned';
      const personNode = ownerMap.get(ownerId);
      return personNode?.name || personNode?.displayName || personNode?.email || ownerId || 'Unknown';
    };

    const formatTaskLine = (task) => {
      const timestamp = task.updatedAt || task.createdAt;
      const dateLabel = formatDateTimeDisplay(timestamp);
      if (isAdminContext) {
        const assigneeName = getPersonDisplayName(task.assignedTo);
        return `${dateLabel} • ${task.title} • ${task.statusLabel} • Assigned to ${assigneeName}`;
      }
      return `${dateLabel} • ${task.statusLabel} • ${task.title}`;
    };

    const formatOverdueLine = (task) => {
      const deadlineLabel = formatDateDisplay(task.deadline);
      const timestamp = task.updatedAt || task.createdAt;
      const updatedLabel = timestamp ? formatDateDisplay(timestamp) : 'N/A';
      if (isAdminContext) {
        const assigneeName = getPersonDisplayName(task.assignedTo);
        return `${task.title} • Due ${deadlineLabel} • Assigned to ${assigneeName} • Last update ${updatedLabel}`;
      }
      return `${task.title} • Due ${deadlineLabel} • Last update ${updatedLabel}`;
    };

    return (
      <View style={[styles.summaryModal, { backgroundColor: theme.colors.background, borderColor: theme.colors.border }]}>
        <ScrollView showsVerticalScrollIndicator={false}>
          <Text style={[styles.summaryTitle, { color: theme.colors.text }]}>
            {person.name || person.displayName || person.email || 'Unnamed'}
          </Text>
          <Text
            style={[
              styles.summaryContextChip,
              { backgroundColor: theme.colors.primary + '14', color: theme.colors.primary },
            ]}
          >
            {contextChipLabel}
          </Text>

          <Text style={[styles.summarySubtitle, { color: theme.colors.text + '88' }]}>
            {person.email || 'No email provided'}
          </Text>

          {/* --- Intelligence Cards --- */}
          <View style={{ flexDirection: 'row', marginTop: 16, marginBottom: 8, gap: 8 }}>
            {/* Badge Card */}
            <View style={{ flex: 1, backgroundColor: theme.colors.surface, borderRadius: 8, padding: 10, alignItems: 'center', borderWidth: 1, borderColor: metrics.efficiencyBadge?.color || '#ccc' }}>
              <Ionicons name={metrics.efficiencyBadge?.icon || 'person'} size={20} color={metrics.efficiencyBadge?.color || theme.colors.text} />
              <Text style={{ fontSize: 12, fontWeight: 'bold', color: theme.colors.text, marginTop: 4 }}>{metrics.efficiencyBadge?.label || 'Member'}</Text>
              <Text style={{ fontSize: 10, color: theme.colors.text + '88' }}>Efficiency</Text>
            </View>

            {/* Focus Card */}
            <View style={{ flex: 1, backgroundColor: theme.colors.surface, borderRadius: 8, padding: 10, alignItems: 'center', borderWidth: 1, borderColor: theme.colors.border }}>
              <Ionicons name="briefcase-outline" size={20} color={theme.colors.primary} />
              <Text style={{ fontSize: 12, fontWeight: 'bold', color: theme.colors.text, marginTop: 4 }}>{metrics.workFocus || 'Balanced'}</Text>
              <Text style={{ fontSize: 10, color: theme.colors.text + '88' }}>Focus Area</Text>
            </View>

            {/* Stagnation Card (only if relevant) */}
            <View style={{ flex: 1, backgroundColor: metrics.stagnationCount > 0 ? '#FFEBEE' : theme.colors.surface, borderRadius: 8, padding: 10, alignItems: 'center', borderWidth: 1, borderColor: metrics.stagnationCount > 0 ? '#FFCDD2' : theme.colors.border }}>
              <Ionicons name={metrics.stagnationCount > 0 ? 'warning' : 'checkmark-circle-outline'} size={20} color={metrics.stagnationCount > 0 ? '#D32F2F' : '#4CAF50'} />
              <Text style={{ fontSize: 12, fontWeight: 'bold', color: metrics.stagnationCount > 0 ? '#D32F2F' : theme.colors.text, marginTop: 4 }}>
                {metrics.stagnationCount > 0 ? `${metrics.stagnationCount} Stalled` : 'Flowing'}
              </Text>
              <Text style={{ fontSize: 10, color: metrics.stagnationCount > 0 ? '#D32F2F' : theme.colors.text + '88' }}>Stagnation</Text>
            </View>
          </View>

          <View style={styles.summaryGrid}>
            {summaryStats.map(stat => (
              <View key={stat.label} style={[styles.summaryTile, { backgroundColor: theme.colors.card }]}>
                <Text style={[styles.summaryTileLabel, { color: theme.colors.text + '66' }]}>{stat.label}</Text>
                <Text style={[styles.summaryTileValue, { color: theme.colors.text }]}>{stat.value}</Text>
              </View>
            ))}
          </View>

          <View style={styles.summarySection}>
            <Text style={[styles.summarySectionTitle, { color: theme.colors.text }]}>Status Breakdown</Text>
            {statusBreakdown.map(item => (
              <View key={item.key} style={styles.summaryStatusRow}>
                <Text style={[styles.summaryStatusLabel, { color: theme.colors.text }]}>{item.label}</Text>
                <Text style={[styles.summaryStatusValue, { color: theme.colors.text }]}>{item.value}</Text>
              </View>
            ))}
          </View>

          <View style={styles.summarySection}>
            <Text style={[styles.summarySectionTitle, { color: theme.colors.text }]}>{overdueTitle}</Text>
            {overdueTasks.length ? (
              overdueTasks.map(task => (
                <Text key={task.id} style={[styles.summaryListItem, { color: theme.colors.text }]}>
                  {formatOverdueLine(task)}
                </Text>
              ))
            ) : (
              <Text style={[styles.summaryEmptyText, { color: theme.colors.text + '88' }]}>{emptyOverdueMessage}</Text>
            )}
          </View>

          <View style={styles.summarySection}>
            <Text style={[styles.summarySectionTitle, { color: theme.colors.text }]}>{recentTitle}</Text>
            {recentActivity.length ? (
              recentActivity.map(task => (
                <Text key={`${task.id}-activity`} style={[styles.summaryListItem, { color: theme.colors.text }]}>
                  {formatTaskLine(task)}
                </Text>
              ))
            ) : (
              <Text style={[styles.summaryEmptyText, { color: theme.colors.text + '88' }]}>{emptyRecentMessage}</Text>
            )}
          </View>

          <View style={styles.summarySection}>
            <Text style={[styles.summarySectionTitle, { color: theme.colors.text }]}>{tasksSectionTitle}</Text>
            {topTasks.length ? (
              topTasks.map(task => (
                <Text key={`${task.id}-snapshot`} style={[styles.summaryListItem, { color: theme.colors.text }]}>
                  {isAdminContext
                    ? `${task.title} • ${task.statusLabel} • Assigned to ${getPersonDisplayName(task.assignedTo)}`
                    : `${task.title} • ${task.statusLabel}`}
                </Text>
              ))
            ) : (
              <Text style={[styles.summaryEmptyText, { color: theme.colors.text + '88' }]}>{emptyTasksMessage}</Text>
            )}
          </View>
        </ScrollView>
        <Pressable
          onPress={closePersonSummary}
          style={[styles.closeButton, { backgroundColor: theme.colors.primary, marginTop: 16 }]}
        >
          <Text style={styles.closeButtonText}>Close</Text>
        </Pressable>
      </View>
    );
  };

  const taskStatusOptions = useMemo(() => ([
    { key: 'all', label: 'All' },
    { key: STATUS.PENDING, label: statusLabel(STATUS.PENDING) },
    { key: STATUS.IN_PROGRESS, label: statusLabel(STATUS.IN_PROGRESS) },
    { key: STATUS.COMPLETED, label: statusLabel(STATUS.COMPLETED) },
    { key: STATUS.REJECTED, label: statusLabel(STATUS.REJECTED) },
    { key: 'overdue', label: 'Overdue' },
  ]), []);

  const normalizedStatus = (status) => normalizeStatus(status || '');

  const filteredModalData = useMemo(() => {
    if (!listModal.visible) return [];

    if (listModal.type === 'tasks') {
      return normalizedTasks.filter(task => {
        const normalized = normalizedStatus(task.status);
        if (taskStatusFilter === 'all') return true;
        if (taskStatusFilter === 'overdue') {
          return task.isOverdue;
        }
        return normalized === taskStatusFilter;
      });
    }

    if (listModal.type === 'users') {
      return [...users].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }
    if (listModal.type === 'admins') {
      return [...admins].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }
    return [];
  }, [listModal, normalizedTasks, taskStatusFilter, users, admins]); // Update dependency

  const renderModalContent = () => {
    if (!listModal.visible) return null;

    if (listModal.type === 'tasks') {
      return (
        <View style={[styles.modalContent, { backgroundColor: theme.colors.background }]}>
          <Text style={[styles.modalTitle, { color: theme.colors.text }]}>Tasks</Text>
          <View style={styles.statusChipRow}>
            {taskStatusOptions.map(option => {
              const isActive = option.key === taskStatusFilter;
              return (
                <Pressable
                  key={option.key}
                  onPress={() => setTaskStatusFilter(option.key)}
                  style={[
                    styles.statusChip,
                    {
                      backgroundColor: isActive ? theme.colors.primary : theme.colors.card,
                      borderColor: isActive ? theme.colors.primary : theme.colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: isActive ? '#fff' : theme.colors.text, fontWeight: '600' }}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <FlatList
            data={filteredModalData}
            keyExtractor={(item) => item.taskId || item.id}
            style={{ maxHeight: 600 }}
            renderItem={({ item }) => {
              const getPriorityColor = (p) => {
                const lower = (p || '').toLowerCase();
                if (lower === 'critical') return '#FF5252';
                if (lower === 'high') return '#FF9800';
                if (lower === 'medium') return '#2196F3';
                return '#9E9E9E';
              };
              const priorityColor = getPriorityColor(item.priority);

              const getStatusColor = (s, overdue) => {
                if (overdue) return '#D32F2F'; // Red for Overdue
                const lower = (s || '').toLowerCase();
                if (lower === 'completed') return '#4CAF50'; // Green
                if (lower === 'inprogress') return '#2196F3'; // Blue
                if (lower === 'pending') return '#FF9800'; // Orange
                if (lower === 'rejected') return '#9E9E9E'; // Grey
                return theme.colors.border;
              };
              const statusColor = getStatusColor(item.status, item.isOverdue);

              return (
                <View style={[styles.taskRow, { alignItems: 'flex-start', paddingVertical: 12 }]}>
                  <View style={{ width: 4, height: '100%', backgroundColor: statusColor, marginRight: 12, borderRadius: 2 }} />

                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4, justifyContent: 'space-between' }}>
                      <Text style={[styles.taskTitle, { color: theme.colors.text, flex: 1, fontSize: 15, marginRight: 8 }]} numberOfLines={1}>
                        {item.title || 'Untitled Task'}
                      </Text>
                      <View style={{ backgroundColor: priorityColor + '15', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                        <Text style={{ color: priorityColor, fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase' }}>
                          {item.priority || 'Normal'}
                        </Text>
                      </View>
                    </View>

                    {item.description ? (
                      <Text style={{ fontSize: 13, color: theme.colors.text + '99', marginBottom: 8, lineHeight: 18 }} numberOfLines={2}>
                        {item.description}
                      </Text>
                    ) : null}

                    <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Ionicons name="person-circle-outline" size={14} color={theme.colors.text + '80'} style={{ marginRight: 4 }} />
                        <Text style={{ fontSize: 12, color: theme.colors.text + '99' }}>
                          {item.assignedToName || 'Unassigned'}
                        </Text>
                      </View>

                      <Text style={{ fontSize: 10, color: theme.colors.border }}>|</Text>

                      {/* Assignment Source */}
                      <Text style={{ fontSize: 12, color: theme.colors.text + '80', fontStyle: 'italic' }}>
                        {item.assignedBy === item.assignedTo ? 'Personal' : `By ${item.assignedByName || 'Unknown'}`}
                      </Text>

                      <Text style={{ fontSize: 10, color: theme.colors.border }}>|</Text>

                      <Text style={{ fontSize: 12, color: theme.colors.primary, fontWeight: '500' }}>{statusLabel(item.status)}</Text>

                      {item.deadline && (
                        <>
                          <Text style={{ fontSize: 10, color: theme.colors.border }}>|</Text>
                          <Text style={{ fontSize: 12, color: item.isOverdue ? '#D32F2F' : theme.colors.text + '66' }}>
                            {new Date(item.deadline?.toDate?.() || item.deadline).toLocaleDateString()}
                          </Text>
                        </>
                      )}
                    </View>
                  </View>
                </View>
              );
            }}
            ListEmptyComponent={
              <Text style={{ color: theme.colors.text + '88', textAlign: 'center', marginVertical: 16 }}>
                No tasks for this filter.
              </Text>
            }
          />
          <Pressable
            onPress={() => {
              setListModal({ visible: false, type: null });
              closePersonSummary();
            }}
            style={[styles.closeButton, { backgroundColor: theme.colors.primary }]}
          >
            <Text style={styles.closeButtonText}>Close</Text>
          </Pressable>
        </View>
      );
    }

    const isUsers = listModal.type === 'users';
    const title = isUsers ? 'All Users' : 'All Admins';
    const listData = isUsers ? users : admins;
    const contextMode = isUsers ? 'user' : 'admin';

    const searchValue = directorySearch.trim().toLowerCase();
    const filteredListData = searchValue.length
      ? listData.filter(person => {
        const name = (person.name || person.displayName || '').toLowerCase();
        const email = (person.email || '').toLowerCase();
        return name.includes(searchValue) || email.includes(searchValue);
      })
      : listData;

    return (
      <View style={[styles.modalContent, { backgroundColor: theme.colors.background }]}>
        <Text style={[styles.modalTitle, { color: theme.colors.text }]}>{title}</Text>
        <TextInput
          value={directorySearch}
          onChangeText={setDirectorySearch}
          placeholder={`Search ${isUsers ? 'users' : 'admins'}...`}
          placeholderTextColor={theme.colors.text + '66'}
          style={[
            styles.directorySearchInput,
            { borderColor: theme.colors.border, backgroundColor: theme.colors.card, color: theme.colors.text },
          ]}
          autoCapitalize="none"
        />
        <FlatList
          data={filteredListData}
          keyExtractor={(item, index) => getOwnerId(item) || item.email || `${title}-${index}`}
          style={{ maxHeight: 320 }}
          renderItem={({ item }) => {
            const ownerId = getOwnerId(item);
            const metrics = getMetricsForPerson(item, contextMode);
            const totalTasks = metrics.total ?? 0;
            const completionRate = formatPercentDisplay(metrics.completionRate);
            const canSummarize = Boolean(ownerId);
            const downloadKey = ownerId ? `${contextMode}:${ownerId}` : null;
            const isDownloading = downloadKey ? downloadingUserId === downloadKey : false;

            return (
              <View style={styles.userListItem}>
                <View style={styles.userRow}>
                  <Ionicons
                    name={isUsers ? 'person-outline' : 'shield-checkmark-outline'}
                    size={18}
                    color={theme.colors.primary}
                    style={{ marginRight: 12 }}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.userName, { color: theme.colors.text }]} numberOfLines={1}>
                      {item.name || item.email || 'Unnamed'}
                    </Text>
                    <Text style={[styles.userMeta, { color: theme.colors.text + '88' }]} numberOfLines={1}>
                      {item.email || 'No email provided'}
                    </Text>
                    <Text style={[styles.userMeta, { color: theme.colors.text + '66', marginTop: 2 }]} numberOfLines={1}>
                      Tasks: {totalTasks} • Completion: {completionRate}
                    </Text>
                  </View>
                </View>
                <View style={styles.userActionRow}>
                  <Pressable
                    style={[
                      styles.userActionButton,
                      {
                        backgroundColor: theme.colors.primary + '14',
                        borderColor: theme.colors.primary,
                        opacity: canSummarize ? 1 : 0.5,
                      },
                    ]}
                    onPress={() => handleViewPersonSummary(item, contextMode)}
                    disabled={!canSummarize}
                  >
                    <Text
                      style={[
                        styles.userActionButtonText,
                        { color: canSummarize ? theme.colors.primary : theme.colors.text + '55' },
                      ]}
                    >
                      View Summary
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.userActionButton,
                      styles.userActionButtonSecondary,
                      {
                        backgroundColor: theme.colors.primary,
                        opacity: !canSummarize || isDownloading ? 0.6 : 1,
                      },
                    ]}
                    onPress={() => handleDownloadPersonSummary(item, contextMode)}
                    disabled={!canSummarize || isDownloading}
                  >
                    {isDownloading ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={[styles.userActionButtonText, { color: '#fff' }]}>Download </Text>
                    )}
                  </Pressable>
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            <Text style={{ color: theme.colors.text + '88', textAlign: 'center', marginVertical: 16 }}>
              No records available.
            </Text>
          }
        />
        <Pressable
          onPress={() => {
            setListModal({ visible: false, type: null });
            closePersonSummary();
          }}
          style={[styles.closeButton, { backgroundColor: theme.colors.primary }]}
        >
          <Text style={styles.closeButtonText}>Close</Text>
        </Pressable>
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={{ color: theme.colors.text, marginTop: 10 }}>Loading dashboard...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <View style={styles.header}>
        <Text style={[styles.headerTitle, { color: theme.colors.text, marginBottom: 8 }]}>Super Admin Dashboard</Text>
      </View>

      <View style={styles.cardsGrid}>
        {infoCards.map(card => {
          const isInteractive = typeof card.onPress === 'function';
          const cardBackground = theme.dark ? card.background + '33' : card.background + '1A';
          const borderColor = theme.dark ? card.background + '55' : card.background + '55';
          const iconBackground = theme.dark ? card.background + '66' : card.background;

          const CardComponent = isInteractive ? Pressable : View;

          return (
            <CardComponent
              key={card.key}
              onPress={card.onPress}
              style={[styles.infoCard, { backgroundColor: cardBackground, borderColor, shadowColor: card.background }]}
              disabled={!isInteractive}
            >
              <View style={styles.infoHeader}>
                <View>
                  <Text style={[styles.infoTitle, { color: theme.colors.text }]}>{card.label}</Text>
                  <Text style={[styles.infoCaption, { color: theme.colors.text }]}>
                    {typeof card.metric === 'number' ? `${card.metric} total` : card.metric}
                  </Text>
                </View>
                <View style={[styles.infoIconWrap, { backgroundColor: iconBackground }]}>
                  <Ionicons name={card.icon} size={18} color="#fff" />
                </View>
              </View>
              <Text style={[styles.infoMetric, { color: theme.colors.text }]}>
                {card.key === 'download' && downloadingReport
                  ? <ActivityIndicator size="small" color={theme.dark ? '#fff' : '#000'} />
                  : typeof card.metric === 'number'
                    ? card.metric
                    : (card.metricDisplay || card.metric)}
              </Text>
            </CardComponent>
          );
        })}
      </View>

      <DashboardCharts tasks={tasks} admins={admins} users={users} />

      <Modal
        visible={listModal.visible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setListModal({ visible: false, type: null });
          closePersonSummary();
        }}
      >
        <View style={styles.modalBackdrop}>
          {renderModalContent()}
        </View>
      </Modal>

      <Modal
        visible={userSummaryModal.visible}
        transparent
        animationType="fade"
        onRequestClose={closePersonSummary}
      >
        <View style={styles.modalBackdrop}>
          {renderPersonSummaryModal()}
        </View>
      </Modal>

      <View style={styles.requestFabContainer}>
        <Pressable
          style={[styles.requestFab, { backgroundColor: theme.colors.primary }]}
          onPress={() => setRequestsModalVisible(true)}
        >
          <Ionicons name="chatbubbles-outline" size={22} color="#FFFFFF" />
          <Text style={{ color: "#FFFFFF", fontWeight: '600', marginLeft: 8 }}>Requests</Text>
          {newRequestCount > 0 && (
            <View style={styles.requestBadge}>
              <Text style={styles.requestBadgeText}>{newRequestCount}</Text>
            </View>
          )}
        </Pressable>
      </View>

      <Modal
        visible={requestsModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setRequestsModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.requestModal, { backgroundColor: theme.colors.card }]}>
            <Pressable style={styles.requestModalCloseIcon} onPress={() => setRequestsModalVisible(false)}>
              <Ionicons name="close" size={26} color={theme.colors.text} />
            </Pressable>
            <Text style={[styles.modalTitle, { color: theme.colors.text }]}>Requests</Text>
            {loadingRequests ? (
              <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginTop: 16 }} />
            ) : actionableRequests.length === 0 ? (
              <Text style={{ color: theme.colors.text, textAlign: 'center', marginTop: 16 }}>
                No active requests at the moment.
              </Text>
            ) : (
              <FlatList
                data={actionableRequests}
                keyExtractor={(item) => item.requestId}
                contentContainerStyle={{ paddingVertical: 8 }}
                renderItem={({ item }) => (
                  <RequestCard
                    request={item}
                    theme={theme}
                    expanded={expandedRequestId === item.requestId}
                    onToggle={() =>
                      setExpandedRequestId(prev => (prev === item.requestId ? null : item.requestId))
                    }
                    showRecipient={false}
                    showRequesterDetails
                    footerSlot={
                      <View style={styles.requestStatusRow}>
                        {['new', 'pending', 'fulfilled', 'rejected'].map(status => {
                          const statusActive = (item.status || '').toLowerCase() === status;
                          return (
                            <Pressable
                              key={status}
                              onPress={() => openStatusModal(item, status)}
                              style={[
                                styles.requestStatusChip,
                                {
                                  borderColor: theme.colors.primary,
                                  backgroundColor: statusActive ? theme.colors.primary : 'transparent',
                                },
                              ]}
                            >
                              <Text style={{ color: statusActive ? '#fff' : theme.colors.primary, fontWeight: '600' }}>
                                {status === 'rejected' ? 'Reject' : status.charAt(0).toUpperCase() + status.slice(1)}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    }
                  />
                )}
              />
            )}
          </View>
        </View>
      </Modal>

      <Modal
        visible={statusActionContext.visible}
        transparent
        animationType="fade"
        onRequestClose={closeStatusModal}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.remarkModal, { backgroundColor: theme.colors.card }]}>
            <Text style={[styles.modalTitle, { color: theme.colors.text }]}>
              {`Update status to ${statusActionContext.status || ''}`}
            </Text>
            <Text style={{ color: theme.colors.text, marginBottom: 8 }}>Add an optional remark.</Text>
            <TextInput
              style={[styles.remarkInput, { borderColor: theme.colors.border, color: theme.colors.text }]}
              placeholder="Add a note..."
              placeholderTextColor={theme.colors.text + '66'}
              multiline
              value={statusRemark}
              onChangeText={setStatusRemark}
            />
            <View style={styles.remarkActionRow}>
              <Pressable style={[styles.remarkButton, { backgroundColor: theme.colors.border }]} onPress={closeStatusModal}>
                <Text style={{ color: theme.colors.text }}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.remarkButton, { backgroundColor: theme.colors.primary }]} onPress={handleStatusConfirm}>
                <Text style={{ color: '#fff', fontWeight: '600' }}>Update</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
};

export default DashboardScreen;

const generateDashboardReport = async ({ admins, users, tasks, statusCounts }) => {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const margin = 40;
  const accentColor = rgb(0.18, 0.36, 0.82);
  const bodyColor = rgb(0.12, 0.12, 0.14);
  const mutedColor = rgb(0.45, 0.45, 0.5);
  const surfaceColor = rgb(0.97, 0.99, 1);
  const borderColor = rgb(0.82, 0.87, 0.95);

  let page = pdfDoc.addPage();
  let { width, height } = page.getSize();
  let cursorY = height - margin;

  const addPage = () => {
    page = pdfDoc.addPage();
    ({ width, height } = page.getSize());
    cursorY = height - margin;
  };

  const ensureSpace = (required) => {
    if (cursorY - required < margin) {
      addPage();
    }
  };

  const drawTextLine = (text, size = 12, options = {}) => {
    const { font = fontRegular, color = bodyColor, gap = 6 } = options;
    ensureSpace(size + gap);
    page.drawText(text, { x: margin, y: cursorY - size, size, font, color });
    cursorY -= size + gap;
  };

  // --- Styling Helper: Premium Header ---
  const drawSectionTitle = (title, color = accentColor) => {
    ensureSpace(32);
    const bgHeight = 26;
    page.drawRectangle({
      x: margin - 5,
      y: cursorY - 22,
      width: width - (margin * 2) + 10,
      height: bgHeight,
      color: color,
      opacity: 0.1,
    });
    // Side Accent
    page.drawRectangle({
      x: margin - 5,
      y: cursorY - 22,
      width: 4,
      height: bgHeight,
      color: color,
    });

    page.drawText(title, {
      x: margin + 8,
      y: cursorY - 18,
      size: 16,
      font: fontBold,
      color: color,
    });
    cursorY -= 36;
  };


  const drawDivider = () => {
    ensureSpace(18);
    const lineY = cursorY - 8;
    page.drawLine({
      start: { x: margin, y: lineY },
      end: { x: width - margin, y: lineY },
      thickness: 1,
      color: borderColor,
    });
    cursorY = lineY - 10;
  };

  const drawTitleBlock = () => {
    const blockHeight = 78;
    ensureSpace(blockHeight + 16);
    const top = cursorY;
    const bottom = cursorY - blockHeight;
    page.drawRectangle({
      x: margin - 6,
      y: bottom,
      width: width - (margin - 6) * 2,
      height: blockHeight,
      color: surfaceColor,
      borderColor: accentColor,
      borderWidth: 1.2,
    });

    page.drawText('Super Admin Dashboard Report', {
      x: margin,
      y: top - 28,
      size: 22,
      font: fontBold,
      color: accentColor,
    });
    page.drawText(`Generated on ${new Date().toLocaleString()}`, {
      x: margin,
      y: top - 50,
      size: 11,
      font: fontRegular,
      color: mutedColor,
    });
    cursorY = bottom - 18;
  };

  const drawMetricCards = (items, columns = 2) => {
    if (!items.length) return;
    const spacing = 12;
    const usableWidth = width - margin * 2;
    const columnWidth = (usableWidth - spacing * (columns - 1)) / columns;
    const cardHeight = 64;

    for (let i = 0; i < items.length; i += columns) {
      const rowItems = items.slice(i, i + columns);
      ensureSpace(cardHeight + 12);
      const rowTop = cursorY;
      const rowBottom = cursorY - cardHeight;

      rowItems.forEach((item, index) => {
        const cardX = margin + index * (columnWidth + spacing);
        const titleY = rowTop - 22;
        const valueY = rowTop - 44;

        page.drawRectangle({
          x: cardX,
          y: rowBottom,
          width: columnWidth,
          height: cardHeight,
          color: surfaceColor,
          borderColor,
          borderWidth: 1,
        });

        page.drawText(String(item.label), {
          x: cardX + 12,
          y: titleY,
          size: 11,
          font: fontBold,
          color: mutedColor,
        });

        page.drawText(String(item.value), {
          x: cardX + 12,
          y: valueY,
          size: 16,
          font: fontBold,
          color: bodyColor,
        });
      });

      cursorY = rowBottom - 12;
    }
  };

  const breakWord = (word, maxWidth, size = 11) => {
    if (!word) return [''];
    const chunks = [];
    let buffer = '';
    for (const char of word) {
      const candidate = buffer + char;
      if (
        !buffer ||
        fontRegular.widthOfTextAtSize(candidate, size) <= maxWidth
      ) {
        buffer = candidate;
      } else {
        chunks.push(buffer);
        buffer = char;
      }
    }
    if (buffer) {
      chunks.push(buffer);
    }
    return chunks.length ? chunks : [''];
  };

  const wrapText = (value, maxWidth, size = 11) => {
    const raw = value == null ? '' : String(value);
    if (!raw.trim()) {
      return [''];
    }

    const words = raw.split(/\s+/);
    const lines = [];
    let buffer = '';

    words.forEach(word => {
      const candidate = buffer ? `${buffer} ${word}` : word;
      const candidateWidth = fontRegular.widthOfTextAtSize(candidate, size);

      if (!buffer && candidateWidth > maxWidth) {
        const pieces = breakWord(word, maxWidth, size);
        lines.push(...pieces.slice(0, -1));
        buffer = pieces[pieces.length - 1];
        return;
      }

      if (candidateWidth <= maxWidth) {
        buffer = candidate;
      } else {
        if (buffer) {
          lines.push(buffer);
        }

        if (fontRegular.widthOfTextAtSize(word, size) <= maxWidth) {
          buffer = word;
        } else {
          const pieces = breakWord(word, maxWidth, size);
          lines.push(...pieces.slice(0, -1));
          buffer = pieces[pieces.length - 1];
        }
      }
    });

    if (buffer) {
      lines.push(buffer);
    }

    return lines.length ? lines : [''];
  };

  const drawTable = ({ columns, rows, rowLimit }) => {
    const data = rowLimit ? rows.slice(0, rowLimit) : rows;
    if (!data.length) {
      drawTextLine('No data available yet.', 12, { color: mutedColor });
      return;
    }

    const headerHeight = 30;
    const rowPadding = 8;
    const lineHeight = 15;
    const tableWidth = width - margin * 2;
    const cellPadding = 16;
    const totalRatio = columns.reduce((sum, col) => sum + (col.ratio || 1), 0);
    const columnWidths = columns.map(col => (tableWidth * (col.ratio || 1)) / totalRatio);

    const renderHeader = () => {
      if (cursorY - headerHeight < margin) {
        addPage();
      }

      const headerTop = cursorY;
      const headerBottom = headerTop - headerHeight;

      page.drawRectangle({
        x: margin,
        y: headerBottom,
        width: tableWidth,
        height: headerHeight,
        color: accentColor,
      });

      let columnX = margin;
      columns.forEach((col, index) => {
        const cellWidth = columnWidths[index];
        page.drawText(col.title, {
          x: columnX + cellPadding,
          y: headerTop - 20,
          size: 11,
          font: fontBold,
          color: rgb(1, 1, 1),
        });
        columnX += cellWidth;
      });

      cursorY = headerBottom;
    };

    renderHeader();

    let rowCounter = 0;
    data.forEach(row => {
      const lineSets = columns.map((col, index) => {
        const rawValue = col.render ? col.render(row) : row[col.key];
        const columnWidth = Math.max(columnWidths[index] - cellPadding * 2, 12);
        return wrapText(rawValue, columnWidth, 11);
      });

      const maxLines = Math.max(...lineSets.map(lines => lines.length)) || 1;
      const rowHeight = maxLines * lineHeight + rowPadding * 2;

      if (cursorY - rowHeight < margin) {
        addPage();
        renderHeader();
      }

      const rowTop = cursorY;
      const rowBottom = rowTop - rowHeight;

      if (rowCounter % 2 === 1) {
        page.drawRectangle({
          x: margin,
          y: rowBottom,
          width: tableWidth,
          height: rowHeight,
          color: rgb(0.94, 0.97, 1),
        });
      }

      let cellX = margin;
      columns.forEach((col, colIndex) => {
        const cellWidth = columnWidths[colIndex];
        const align = col.align || 'left';
        const lines = lineSets[colIndex];
        const firstLineY = rowTop - rowPadding - lineHeight + 2;

        lines.forEach((line, lineIndex) => {
          const textWidth = fontRegular.widthOfTextAtSize(line, 11);
          let textX = cellX + cellPadding;

          if (align === 'right') {
            textX = cellX + cellWidth - cellPadding - textWidth;
            if (textX < cellX + cellPadding) {
              textX = cellX + cellPadding;
            }
          } else if (align === 'center') {
            textX = cellX + (cellWidth - textWidth) / 2;
            const minX = cellX + cellPadding;
            const maxX = cellX + cellWidth - cellPadding - textWidth;
            if (textX < minX) textX = minX;
            if (textX > maxX) textX = maxX;
          }

          const textY = firstLineY - lineIndex * lineHeight;
          page.drawText(line, {
            x: textX,
            y: textY,
            size: 11,
            font: fontRegular,
            color: bodyColor,
          });
        });

        cellX += cellWidth;
      });

      cursorY = rowBottom;
      rowCounter += 1;
    });

    cursorY -= 18;
  };

  const drawSubHeading = (title) => {
    ensureSpace(26);
    page.drawText(title, {
      x: margin,
      y: cursorY - 16,
      size: 16,
      font: fontBold,
      color: rgb(0.16, 0.24, 0.55),
    });
    cursorY -= 26;
  };

  const truncateText = (text, limit = 120) => {
    if (!text) return 'Untitled';
    const clean = String(text);
    return clean.length > limit ? `${clean.slice(0, limit - 3)}...` : clean;
  };

  const toDate = (value) => {
    if (!value) return null;
    if (typeof value.toDate === 'function') {
      try {
        return value.toDate();
      } catch {
        return null;
      }
    }
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  };

  const hoursBetween = (start, end) => {
    if (!start || !end) return null;
    const diffMs = end.getTime() - start.getTime();
    return diffMs > 0 ? diffMs / (1000 * 60 * 60) : null;
  };

  const formatDuration = (hours) => {
    if (hours === null || hours === undefined || Number.isNaN(hours)) {
      return '—';
    }
    const totalMinutes = Math.round(hours * 60);
    if (totalMinutes <= 0) return '<1 min';
    const days = Math.floor(totalMinutes / (60 * 24));
    const remainingMinutes = totalMinutes - days * 60 * 24;
    const hrs = Math.floor(remainingMinutes / 60);
    const mins = remainingMinutes - hrs * 60;

    const parts = [];
    if (days) parts.push(`${days}d`);
    if (hrs) parts.push(`${hrs}h`);
    if (mins && parts.length < 2) parts.push(`${mins}m`);
    return parts.length ? parts.join(' ') : '<1 min';
  };

  const formatPercent = (value) => {
    if (value === null || value === undefined || Number.isNaN(value)) {
      return '—';
    }
    return `${(value * 100).toFixed(1)}%`;
  };

  const startOfWeek = (date) => {
    const d = new Date(date);
    const day = d.getDay();
    const diff = (day + 6) % 7;
    d.setDate(d.getDate() - diff);
    d.setHours(0, 0, 0, 0);
    return d;
  };

  const endOfWeek = (date) => {
    const d = new Date(date);
    d.setHours(23, 59, 59, 999);
    return d;
  };

  const addDays = (date, days) => {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    return d;
  };

  const formatRangeLabel = (start, end) => {
    const options = { month: 'short', day: 'numeric' };
    return `${start.toLocaleDateString(undefined, options)} - ${end.toLocaleDateString(undefined, options)}`;
  };

  const drawBulletList = (items) => {
    if (!items?.length) {
      drawTextLine('No items to display.', 12, { color: mutedColor });
      return;
    }
    const wrapWidth = width - margin * 2 - 18;
    items.forEach(text => {
      const lines = wrapText(text, wrapWidth, 12);
      const entryHeight = lines.length * 16 + 6;
      ensureSpace(entryHeight);
      lines.forEach((line, index) => {
        const bullet = index === 0 ? '• ' : '  ';
        page.drawText(`${bullet}${line}`, {
          x: margin,
          y: cursorY - 14,
          size: 12,
          font: fontRegular,
          color: bodyColor,
        });
        cursorY -= 16;
      });
      cursorY -= 4;
    });
    cursorY += 4;
  };

  const percentile = (values, ratio) => {
    if (!values?.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const position = (sorted.length - 1) * ratio;
    const lower = Math.floor(position);
    const upper = Math.ceil(position);
    if (lower === upper) {
      return sorted[lower];
    }
    return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
  };

  const ownerDirectory = [...users, ...admins];
  const userMap = new Map(
    ownerDirectory
      .map(person => {
        const key = person?.uid || person?.id;
        return key ? [key, person] : null;
      })
      .filter(Boolean)
  );

  const resolveDeadline = (deadlineValue) => {
    const raw = toDate(deadlineValue);
    if (!raw) {
      return { label: 'N/A', order: Number.POSITIVE_INFINITY };
    }
    return {
      label: raw.toLocaleDateString(),
      order: raw.getTime(),
    };
  };

  const buildTaskRows = (taskList, { statusOverride } = {}) => {
    const rows = taskList.map(task => {
      const assignee = userMap.get(task.assignedTo);
      const name = assignee?.name || assignee?.email || 'Unassigned';
      const email = assignee?.email || 'N/A';
      const normalized = normalizeStatus(task.status);
      const statusText = statusOverride || statusLabel(normalized);
      const { label: deadlineLabel, order } = resolveDeadline(task.deadline);

      return {
        title: truncateText(task.title),
        assignee: truncateText(name, 42),
        email: truncateText(email, 46),
        statusText,
        deadline: deadlineLabel,
        order,
      };
    });

    rows.sort((a, b) => {
      if (a.order === b.order) {
        return a.title.localeCompare(b.title);
      }
      return a.order - b.order;
    });

    return rows.map(({ order, ...rest }) => rest);
  };

  const drawTaskSection = (title, taskList, options = {}) => {
    drawSubHeading(`${title} (${taskList.length})`);

    if (!taskList.length) {
      drawTextLine('No tasks in this category.', 12, { color: mutedColor });
      return;
    }

    const columns = [
      { title: 'Task', key: 'title', ratio: 3.2 },
      { title: 'Assignee', key: 'assignee', ratio: 2.6 },
      { title: 'Email', key: 'email', ratio: 3.6 },
      { title: 'Status', key: 'statusText', ratio: 1.6 },
      { title: 'Due Date', key: 'deadline', ratio: 1.4, align: 'right' },
    ];

    const rows = buildTaskRows(taskList, options);
    drawTable({ columns, rows });
  };


  const now = new Date();

  const enrichedTasks = tasks.map((task, index) => {
    const normalized = normalizeStatus(task.status);
    const createdAt = toDate(task.createdAt);
    const updatedAt = toDate(task.updatedAt);
    const deadline = toDate(task.deadline);
    const priorityRaw = task.priority || 'Medium';
    const priority =
      typeof priorityRaw === 'string' && priorityRaw.trim()
        ? priorityRaw.trim()
        : 'Medium';
    const ownerId =
      task.assignedTo ||
      task.ownerId ||
      task.userId ||
      task.assigneeId ||
      task.uid ||
      null;
    const isCompleted = normalized === STATUS.COMPLETED;
    const isOverdue =
      !!deadline &&
      ((!isCompleted && deadline < now) ||
        (isCompleted && updatedAt && updatedAt > deadline));

    return {
      id: task.id || task.taskId || task.uid || `task-${index}`,
      title: task.title || 'Untitled',
      description: task.description,
      assignedTo: ownerId,
      status: normalized,
      priority,
      createdAt,
      updatedAt,
      deadline,
      isOverdue,
    };
  });

  // --- New Metric: Inactive Users ---
  const activeUserIds = new Set(enrichedTasks.map(t => t.assignedTo).filter(Boolean));
  const inactiveUsers = users.filter(u => !activeUserIds.has(u.uid || u.id));

  // --- Advanced Metrics Calculation & Helpers ---
  const calculateAdvancedMetrics = (taskList, userList, adminList) => {
    // 1. Priority Heatmap
    const priorityOrder = ['Critical', 'High', 'Medium', 'Low', 'None', 'Unassigned'];
    const prioritySet = new Set(enrichedTasks.map(task => task.priority || 'Unassigned'));
    if (!prioritySet.size) prioritySet.add('Unassigned');

    const priorityList = [...prioritySet].sort((a, b) => {
      const idxA = priorityOrder.indexOf(a);
      const idxB = priorityOrder.indexOf(b);
      return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
    });

    const priorityCounts = priorityList.map(pLabel => {
      const subTasks = enrichedTasks.filter(t => (t.priority || 'Unassigned') === pLabel);
      const counts = subTasks.reduce((acc, t) => { acc[t.status] = (acc[t.status] || 0) + 1; return acc; }, {});
      return {
        priority: pLabel,
        pending: counts[STATUS.PENDING] || 0,
        inProgress: counts[STATUS.IN_PROGRESS] || 0,
        completed: counts[STATUS.COMPLETED] || 0,
        rejected: counts[STATUS.REJECTED] || 0,
        overdue: subTasks.filter(t => t.isOverdue).length
      };
    });

    // 2. Performance & At-Risk
    const activeOwners = [...userList, ...adminList].map(p => {
      const uid = p.uid || p.id;
      if (!uid) return null;
      const assigned = enrichedTasks.filter(t => t.assignedTo === uid);
      if (!assigned.length) return null;
      const completed = assigned.filter(t => t.status === STATUS.COMPLETED);
      return {
        name: p.name || p.email || 'Unnamed',
        total: assigned.length,
        completed: completed.length,
        overdue: assigned.filter(t => t.isOverdue).length,
        completionRate: assigned.length ? completed.length / assigned.length : 0,
        overdueRate: assigned.length ? assigned.filter(t => t.isOverdue).length / assigned.length : 0,
        onTimeRate: completed.length ? completed.filter(t => !t.isOverdue).length / completed.length : 0
      };
    }).filter(Boolean);

    const topUsers = [...activeOwners].sort((a, b) => b.completionRate - a.completionRate).slice(0, 3);
    const topAdmins = [...activeOwners].filter(o => o.overdueRate > 0.3).sort((a, b) => b.overdueRate - a.overdueRate).slice(0, 3); // reused variable for "At Risk"

    // 3. Overdue (Critical/High)
    const overdueTasks = enrichedTasks.filter(t => t.isOverdue && ['critical', 'high'].includes((t.priority || '').toLowerCase()));

    // 4. Recent Activity
    const recentActivity = enrichedTasks
      .filter(t => t.updatedAt || t.createdAt)
      .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))
      .slice(0, 10)
      .map(t => `${(t.updatedAt || t.createdAt).toLocaleDateString()} - ${statusLabel(t.status)}: ${truncateText(t.title, 50)}`);

    return { priorityCounts, topUsers, topAdmins, overdueTasks, recentActivity };
  };

  const drawPrioritySection = (data) => {
    drawSectionTitle('Task Distribution by Priority');
    drawTable({
      columns: [
        { title: 'Priority', key: 'priority', ratio: 2 },
        { title: 'Pending', key: 'pending', ratio: 1, align: 'right' },
        { title: 'In Prog', key: 'inProgress', ratio: 1, align: 'right' },
        { title: 'Done', key: 'completed', ratio: 1, align: 'right' },
        { title: 'Overdue', key: 'overdue', ratio: 1, align: 'right' },
      ],
      rows: data
    });
  };

  const drawPerformanceSection = (top, atRisk) => {
    drawSectionTitle('Performance Highlights');
    drawSubHeading('Top Performers');
    drawTable({
      columns: [
        { title: 'Owner', key: 'name', ratio: 3 },
        { title: 'Tasks', key: 'total', ratio: 1, align: 'right' },
        { title: 'Finish Rate', key: 'completionRate', ratio: 1.5, align: 'right', render: r => formatPercent(r.completionRate) },
      ],
      rows: top
    });

    if (atRisk.length) {
      ensureSpace(30);
      drawSubHeading('At-Risk Owners (High Overdue Rate)');
      drawTable({
        columns: [
          { title: 'Owner', key: 'name', ratio: 3 },
          { title: 'Tasks', key: 'total', ratio: 1, align: 'right' },
          { title: 'Overdue', key: 'overdueRate', ratio: 1.5, align: 'right', render: r => formatPercent(r.overdueRate) },
        ],
        rows: atRisk
      });
    }
  };

  const drawOverdueSection = (tasks) => {
    if (!tasks.length) return;
    drawSectionTitle(`Critical Overdue Tasks (${tasks.length})`, rgb(0.9, 0.2, 0.2));
    tasks.forEach(t => {
      ensureSpace(20);
      const owner = userMap.get(t.assignedTo);
      const ownerName = owner?.name || 'Unassigned';
      drawTextLine(`• ${truncateText(t.title, 60)} (${ownerName})`, 11);
    });
  };

  const drawRecentActivity = (lines) => {
    drawSectionTitle('Recent Activity');
    drawBulletList(lines);
  };

  const { priorityCounts, topUsers, topAdmins, overdueTasks: advancedOverdueTasks, recentActivity } = calculateAdvancedMetrics(tasks, users, admins);

  // --- Drawing Sections ---
  drawTitleBlock();

  // 1. System Summary (Existing)
  drawSectionTitle('System Overview');
  drawMetricCards([
    { label: 'Total Admins', value: admins.length },
    { label: 'Total Users', value: users.length },
    { label: 'Total Tasks', value: tasks.length },
    { label: 'Assignments', value: statusCounts.total || tasks.length }, // approximated
  ]);
  drawDivider();

  // 2. Priority Breakdown (New)
  drawPrioritySection(priorityCounts);
  drawDivider();

  // 3. Performance (New)
  drawPerformanceSection(topUsers, topAdmins);
  drawDivider();

  // 4. Overdue (New - High value)
  drawOverdueSection(advancedOverdueTasks);
  drawDivider();

  // 5. Recent Activity (New)
  drawRecentActivity(recentActivity);
  addPage(); // Force new page for full list

  // 6. Detailed Task Listings (Categorized)
  const tasksByStatus = {
    [STATUS.PENDING]: [],
    [STATUS.IN_PROGRESS]: [],
    [STATUS.COMPLETED]: [],
    [STATUS.REJECTED]: [],
    overdue: [],
  };

  tasks.forEach(task => {
    const normalized = normalizeStatus(task.status);
    const deadline = task.deadline?.toDate?.() || task.deadline;
    const isOverdue = deadline && new Date(deadline) < new Date() && normalized !== STATUS.COMPLETED;

    if (isOverdue) tasksByStatus.overdue.push(task);
    if (tasksByStatus[normalized]) tasksByStatus[normalized].push(task);
  });

  const taskSections = [
    { title: 'Pending Tasks', list: tasksByStatus[STATUS.PENDING] },
    { title: 'In Progress Tasks', list: tasksByStatus[STATUS.IN_PROGRESS] },
    { title: 'Completed Tasks', list: tasksByStatus[STATUS.COMPLETED] },
    { title: 'Rejected Tasks', list: tasksByStatus[STATUS.REJECTED] },
    { title: 'Overdue Tasks', list: tasksByStatus.overdue, options: { statusOverride: 'Overdue' } },
  ];

  taskSections.forEach(section => {
    drawTaskSection(section.title, section.list, section.options);
  });

  // --- New Section: Deep Dive (Critical Tasks) ---
  const criticalTasks = tasksByStatus[STATUS.PENDING].concat(tasksByStatus[STATUS.IN_PROGRESS])
    .filter(t => (t.priority || '').toLowerCase() === 'critical');

  if (criticalTasks.length > 0) {
    addPage();
    drawSectionTitle('Deep Dive: Critical Tasks', rgb(0.8, 0.1, 0.1));

    criticalTasks.forEach(task => {
      ensureSpace(50);
      // Task Header
      page.drawText(`• ${truncateText(task.title, 80)}`, {
        x: margin, y: cursorY, size: 12, font: fontBold, color: bodyColor
      });
      cursorY -= 16;

      // Meta details
      const owner = userMap.get(task.assignedTo);
      const meta = `Assignee: ${owner?.name || 'Unassigned'}   |   Status: ${statusLabel(normalizeStatus(task.status))}   |   Due: ${formatDateDisplay(task.deadline)}`;
      page.drawText(meta, { x: margin + 10, y: cursorY, size: 10, font: fontRegular, color: mutedColor });
      cursorY -= 14;

      // Description
      if (task.description) {
        const descLines = wrapText(task.description, width - margin * 2 - 20, 10);
        ensureSpace(descLines.length * 12 + 10);
        descLines.forEach(line => {
          page.drawText(line, { x: margin + 10, y: cursorY, size: 10, font: fontRegular, color: bodyColor });
          cursorY -= 12;
        });
      }
      cursorY -= 12;
    });
  }

  if (inactiveUsers.length > 0) {
    drawDivider();
    drawSectionTitle(`Inactive Users (${inactiveUsers.length})`, rgb(0.7, 0.1, 0.1));
    drawTextLine('Users with no currently assigned tasks:', 11, { color: mutedColor });
    const inactiveNames = inactiveUsers.map(u => u.name || u.email || 'Unknown').join(', ');
    drawBulletList([inactiveNames]);
    cursorY -= 12;
  }



  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes).toString('base64');
};




const generateUserSummaryReport = async ({ person, metrics, mode = 'user' }) => {
  const targetMetrics = metrics || {
    ownerName: person?.name || person?.displayName || person?.email || 'Unnamed',
    ownerEmail: person?.email || 'Not provided',
    tasks: [],
    total: 0,
    completed: 0,
    overdue: 0,
    completionRate: 0,
    onTimeRate: 0,
    avgCompletionHours: null,
    medianCompletionHours: null,
    percentile90CompletionHours: null,
    statusCounts: {
      [STATUS.PENDING]: 0,
      [STATUS.IN_PROGRESS]: 0,
      [STATUS.COMPLETED]: 0,
      [STATUS.REJECTED]: 0,
    },
    recentActivity: [],
    overdueTasks: [],
  };

  const isAdminMode = mode === 'admin';
  const contextTitle = isAdminMode ? 'Admin Assignment Summary' : 'User Task Summary';
  const entityLabel = isAdminMode ? 'Admin' : 'User';
  const overdueLabel = isAdminMode ? 'Overdue Assignments' : 'Overdue';

  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const margin = 40;
  const accentColor = rgb(0.18, 0.36, 0.82);
  const bodyColor = rgb(0.12, 0.12, 0.14);
  const mutedColor = rgb(0.45, 0.45, 0.5);
  const surfaceColor = rgb(1, 1, 1);
  const borderColor = rgb(0.9, 0.9, 0.9);

  const truncateText = (text, limit = 120) => {
    if (!text) return 'Untitled';
    const clean = String(text);
    return clean.length > limit ? `${clean.slice(0, limit - 3)}...` : clean;
  };

  let page = pdfDoc.addPage();
  let { width, height } = page.getSize();
  let cursorY = height - margin;

  // --- Styling Helper: Premium Header ---
  const drawSectionTitle = (title, color = accentColor) => {
    ensureSpace(32);
    const bgHeight = 26;
    page.drawRectangle({
      x: margin - 5,
      y: cursorY - 22,
      width: width - (margin * 2) + 10,
      height: bgHeight,
      color: color,
      opacity: 0.1,
    });
    // Side Accent
    page.drawRectangle({
      x: margin - 5,
      y: cursorY - 22,
      width: 4,
      height: bgHeight,
      color: color,
    });

    page.drawText(title, {
      x: margin + 8,
      y: cursorY - 18,
      size: 16,
      font: fontBold,
      color: color,
    });
    cursorY -= 36;
  };

  const addPage = () => {
    page = pdfDoc.addPage();
    ({ width, height } = page.getSize());
    cursorY = height - margin;
  };

  const ensureSpace = (required) => {
    if (cursorY - required < margin) {
      addPage();
    }
  };

  const drawTextLine = (text, size = 12, options = {}) => {
    const { font = fontRegular, color = bodyColor, gap = 6 } = options;
    ensureSpace(size + gap);
    page.drawText(text, { x: margin, y: cursorY - size, size, font, color });
    cursorY -= size + gap;
  };



  const drawDivider = () => {
    ensureSpace(18);
    const lineY = cursorY - 8;
    page.drawLine({
      start: { x: margin, y: lineY },
      end: { x: width - margin, y: lineY },
      thickness: 1,
      color: borderColor,
    });
    cursorY = lineY - 10;
  };

  const breakWord = (word, maxWidth, size = 11) => {
    if (!word) return [''];
    const chunks = [];
    let buffer = '';
    for (const char of word) {
      const candidate = buffer + char;
      if (!buffer || fontRegular.widthOfTextAtSize(candidate, size) <= maxWidth) {
        buffer = candidate;
      } else {
        chunks.push(buffer);
        buffer = char;
      }
    }
    if (buffer) {
      chunks.push(buffer);
    }
    return chunks.length ? chunks : [''];
  };

  const wrapText = (value, maxWidth, size = 11) => {
    const raw = value == null ? '' : String(value);
    if (!raw.trim()) {
      return [''];
    }

    const words = raw.split(/\s+/);
    const lines = [];
    let buffer = '';

    words.forEach(word => {
      const candidate = buffer ? `${buffer} ${word}` : word;
      const candidateWidth = fontRegular.widthOfTextAtSize(candidate, size);

      if (!buffer && candidateWidth > maxWidth) {
        const pieces = breakWord(word, maxWidth, size);
        lines.push(...pieces.slice(0, -1));
        buffer = pieces[pieces.length - 1];
        return;
      }

      if (candidateWidth <= maxWidth) {
        buffer = candidate;
      } else {
        if (buffer) {
          lines.push(buffer);
        }

        if (fontRegular.widthOfTextAtSize(word, size) <= maxWidth) {
          buffer = word;
        } else {
          const pieces = breakWord(word, maxWidth, size);
          lines.push(...pieces.slice(0, -1));
          buffer = pieces[pieces.length - 1];
        }
      }
    });

    if (buffer) {
      lines.push(buffer);
    }

    return lines.length ? lines : [''];
  };

  const drawTable = ({ columns, rows }) => {
    if (!rows.length) {
      drawTextLine('No data available yet.', 12, { color: mutedColor });
      return;
    }

    const headerHeight = 26;
    const rowPadding = 8;
    const lineHeight = 13;
    const tableWidth = width - margin * 2;
    const cellPadding = 12;
    const totalRatio = columns.reduce((sum, col) => sum + (col.ratio || 1), 0);
    const columnWidths = columns.map(col => (tableWidth * (col.ratio || 1)) / totalRatio);

    const renderHeader = () => {
      if (cursorY - headerHeight < margin) {
        addPage();
      }

      const headerTop = cursorY;
      const headerBottom = headerTop - headerHeight;

      page.drawRectangle({
        x: margin,
        y: headerBottom,
        width: tableWidth,
        height: headerHeight,
        color: accentColor,
      });

      let columnX = margin;
      columns.forEach((col, index) => {
        const cellWidth = columnWidths[index];
        page.drawText(col.title, {
          x: columnX + cellPadding,
          y: headerTop - 18,
          size: 11,
          font: fontBold,
          color: rgb(1, 1, 1),
        });
        columnX += cellWidth;
      });

      cursorY = headerBottom;
    };

    renderHeader();

    rows.forEach((row, rowIndex) => {
      const lineSets = columns.map((col, index) => {
        const rawValue = col.render ? col.render(row) : row[col.key];
        const columnWidth = Math.max(columnWidths[index] - cellPadding * 2, 12);
        return wrapText(rawValue, columnWidth, 11);
      });

      const maxLines = Math.max(...lineSets.map(lines => lines.length)) || 1;
      const rowHeight = maxLines * lineHeight + rowPadding * 2;

      if (cursorY - rowHeight < margin) {
        addPage();
        renderHeader();
      }

      const rowTop = cursorY;
      const rowBottom = rowTop - rowHeight;

      if (rowIndex % 2 === 1) {
        page.drawRectangle({
          x: margin,
          y: rowBottom,
          width: tableWidth,
          height: rowHeight,
          color: rgb(0.94, 0.97, 1),
        });
      }

      let cellX = margin;
      columns.forEach((col, colIndex) => {
        const cellWidth = columnWidths[colIndex];
        const align = col.align || 'left';
        const lines = lineSets[colIndex];
        const firstLineY = rowTop - rowPadding - lineHeight + 2;

        lines.forEach((line, lineIndex) => {
          const textWidth = fontRegular.widthOfTextAtSize(line, 11);
          let textX = cellX + cellPadding;

          if (align === 'right') {
            textX = cellX + cellWidth - cellPadding - textWidth;
            if (textX < cellX + cellPadding) {
              textX = cellX + cellPadding;
            }
          } else if (align === 'center') {
            textX = cellX + (cellWidth - textWidth) / 2;
            const minX = cellX + cellPadding;
            const maxX = cellX + cellWidth - cellPadding - textWidth;
            if (textX < minX) textX = minX;
            if (textX > maxX) textX = maxX;
          }

          const textY = firstLineY - lineIndex * lineHeight;
          page.drawText(line, {
            x: textX,
            y: textY,
            size: 11,
            font: fontRegular,
            color: bodyColor,
          });
        });

        cellX += cellWidth;
      });

      cursorY = rowBottom;
    });

    cursorY -= 16;
  };

  const formatDuration = (hours) => {
    if (hours === null || hours === undefined || Number.isNaN(hours)) {
      return '—';
    }
    const totalMinutes = Math.round(hours * 60);
    if (totalMinutes <= 0) return '<1 min';
    const days = Math.floor(totalMinutes / (60 * 24));
    const remainder = totalMinutes - days * 60 * 24;
    const hrs = Math.floor(remainder / 60);
    const mins = remainder - hrs * 60;
    const parts = [];
    if (days) parts.push(`${days}d`);
    if (hrs) parts.push(`${hrs}h`);
    if (mins && parts.length < 2) parts.push(`${mins}m`);
    return parts.length ? parts.join(' ') : '<1 min';
  };

  const formatPercent = (value) => {
    if (value === null || value === undefined || Number.isNaN(value)) {
      return '—';
    }
    return `${(value * 100).toFixed(1)}%`;
  };

  const ownerName = targetMetrics.ownerName || person?.name || person?.displayName || person?.email || 'Unnamed';
  const ownerEmail = targetMetrics.ownerEmail || person?.email || 'Not provided';
  const statusCounts = targetMetrics.statusCounts || {};
  const overdueCount = targetMetrics.overdue || 0;
  const keyMetrics = [
    { label: isAdminMode ? 'Total Assigned' : 'Total Tasks', value: targetMetrics.total || 0 },
    { label: 'Completed', value: targetMetrics.completed || 0 },
    { label: overdueLabel, value: overdueCount },
    { label: 'Completion Rate', value: formatPercent(targetMetrics.completionRate) },
    { label: 'On-Time Rate', value: formatPercent(targetMetrics.onTimeRate) },
    { label: 'Avg Completion Time', value: formatDuration(targetMetrics.avgCompletionHours) },
    { label: 'Median Completion', value: formatDuration(targetMetrics.medianCompletionHours) },
    { label: 'P90 Completion', value: formatDuration(targetMetrics.percentile90CompletionHours) },
  ];

  const drawMetricCards = (items) => {
    if (!items.length) return;
    const spacing = 12;
    const usableWidth = width - margin * 2;
    const columns = 2;
    const columnWidth = (usableWidth - spacing * (columns - 1)) / columns;
    const cardHeight = 56;

    for (let i = 0; i < items.length; i += columns) {
      const rowItems = items.slice(i, i + columns);
      ensureSpace(cardHeight + 12);
      const rowTop = cursorY;
      const rowBottom = rowTop - cardHeight;

      rowItems.forEach((item, index) => {
        const cardX = margin + index * (columnWidth + spacing);
        page.drawRectangle({
          x: cardX,
          y: rowBottom,
          width: columnWidth,
          height: cardHeight,
          color: surfaceColor,
          borderColor,
          borderWidth: 1,
        });
        page.drawText(String(item.label), {
          x: cardX + 12,
          y: rowTop - 22,
          size: 11,
          font: fontBold,
          color: mutedColor,
        });
        page.drawText(String(item.value), {
          x: cardX + 12,
          y: rowTop - 40,
          size: 15,
          font: fontBold,
          color: bodyColor,
        });
      });

      cursorY = rowBottom - 12;
    }
  };

  drawTextLine(contextTitle, 20, { font: fontBold, color: accentColor });
  drawTextLine(
    `Generated on ${new Date().toLocaleString()}`,
    11,
    { color: mutedColor }
  );
  drawTextLine(
    `${entityLabel}: ${ownerName}`,
    12,
    { color: bodyColor }
  );
  drawTextLine(
    `Email: ${ownerEmail}`,
    12,
    { color: bodyColor }
  );

  drawDivider();
  drawSectionTitle('Key Metrics');
  drawMetricCards(keyMetrics);

  drawSectionTitle('Status Breakdown');
  const breakdownRows = [
    { label: statusLabel(STATUS.PENDING), value: statusCounts[STATUS.PENDING] || 0 },
    { label: statusLabel(STATUS.IN_PROGRESS), value: statusCounts[STATUS.IN_PROGRESS] || 0 },
    { label: statusLabel(STATUS.COMPLETED), value: statusCounts[STATUS.COMPLETED] || 0 },
    { label: statusLabel(STATUS.REJECTED), value: statusCounts[STATUS.REJECTED] || 0 },
    { label: overdueLabel, value: overdueCount },
  ];
  breakdownRows.forEach(row => drawTextLine(`${row.label}: ${row.value}`));

  const tasks = Array.isArray(targetMetrics.tasks) ? targetMetrics.tasks : [];
  const recentActivity = Array.isArray(targetMetrics.recentActivity) ? targetMetrics.recentActivity : [];
  const overdueTasks = Array.isArray(targetMetrics.overdueTasks) ? targetMetrics.overdueTasks : [];
  const recentTitle = isAdminMode ? 'Recent Assignment Activity' : 'Recent Activity';
  const overdueTitle = isAdminMode ? 'Overdue Assignments' : 'Overdue Snapshot';
  const tasksSectionTitle = isAdminMode ? 'Assigned Tasks' : 'Tasks';
  const noRecentMessage = isAdminMode ? 'No recent assignments recorded.' : 'No recent activity recorded.';
  const noOverdueMessage = isAdminMode ? 'No overdue assignments at the moment.' : 'No overdue tasks at the moment.';

  drawSectionTitle(recentTitle);
  if (!recentActivity.length) {
    drawTextLine(noRecentMessage, 12, { color: mutedColor });
  } else {
    recentActivity.slice(0, 8).forEach(task => {
      const timestamp = task.updatedAt || task.createdAt;
      const assigneeName = task.assignedToName || 'Unassigned';
      const line = isAdminMode
        ? `${timestamp ? new Date(timestamp).toLocaleString() : 'N/A'} • ${task.title} • ${task.statusLabel} • Assigned to ${assigneeName}`
        : `${timestamp ? new Date(timestamp).toLocaleString() : 'N/A'} • ${task.statusLabel} • ${task.title}`;
      drawTextLine(line, 11);
    });
  }

  drawSectionTitle(overdueTitle);
  if (!overdueTasks.length) {
    drawTextLine(noOverdueMessage, 12, { color: mutedColor });
  } else {
    overdueTasks.slice(0, 8).forEach(task => {
      const deadlineLabel = task.deadline ? new Date(task.deadline).toLocaleDateString() : 'N/A';
      const assigneeName = task.assignedToName || 'Unassigned';
      const line = isAdminMode
        ? `${task.title} • Due ${deadlineLabel} • Assigned to ${assigneeName}`
        : `${task.title} • Due ${deadlineLabel}`;
      drawTextLine(line, 11);
    });
  }

  drawSectionTitle(tasksSectionTitle);
  const taskRows = tasks
    .map(task => {
      const deadlineLabel = task.deadline ? new Date(task.deadline).toLocaleDateString() : 'N/A';
      const updatedLabel = task.updatedAt ? new Date(task.updatedAt).toLocaleDateString() : 'N/A';
      return {
        title: task.title,
        status: task.statusLabel,
        priority: task.priority || '-',
        deadline: deadlineLabel,
        updated: updatedLabel,
        assignedToName: task.assignedToName || 'Unassigned',
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title));

  const taskColumns = isAdminMode
    ? [
      { title: 'Task', key: 'title', ratio: 2.6 },
      { title: 'Assigned To', key: 'assignedToName', ratio: 2 },
      { title: 'Status', key: 'status', ratio: 1.2 },
      { title: 'Priority', key: 'priority', ratio: 1.1 },
      { title: 'Due Date', key: 'deadline', ratio: 1.3, align: 'right' },
      { title: 'Last Update', key: 'updated', ratio: 1.3, align: 'right' },
    ]
    : [
      { title: 'Task', key: 'title', ratio: 3 },
      { title: 'Status', key: 'status', ratio: 1.5 },
      { title: 'Priority', key: 'priority', ratio: 1.2 },
      { title: 'Due Date', key: 'deadline', ratio: 1.4, align: 'right' },
      { title: 'Last Update', key: 'updated', ratio: 1.4, align: 'right' },
    ];

  drawTable({
    columns: taskColumns,
    rows: taskRows,
  });

  drawDivider();
  drawTextLine('Summary generated from the latest dashboard data.', 11, { color: mutedColor });

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes).toString('base64');
};





