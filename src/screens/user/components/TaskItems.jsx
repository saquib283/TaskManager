import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import { useTheme } from '../../../hooks/useTheme';
import { STATUS, STATUS_COLORS, normalizeStatus, statusLabel } from '../../../utils/statusUtils';

const coerceDate = (value) => {
    if (!value) return null;
    if (typeof value.toDate === 'function') return value.toDate();
    if (value instanceof Date) return value;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const WORK_LOCATION_META = {
    wfh: { label: 'Home', icon: 'home-outline' },
    office: { label: 'Office', icon: 'business-outline' },
    field: { label: 'Field', icon: 'navigate-outline' },
};

const TaskItem = ({ item, onEdit, onDelete, onStatusChange, onSetDeadline }) => {
    const theme = useTheme();
    const styles = createStyles(theme);
    const [remarksExpanded, setRemarksExpanded] = useState(false);
    const formatDate = (timestamp) => {
        const date = coerceDate(timestamp);
        if (!date) return 'No deadline';
        return date.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
        });
    };

    const getDisplayStatus = (task) => {
        const now = new Date();
        const normalizedStatus = normalizeStatus(task.status);
        const deadlineDate = coerceDate(task.deadline);
        const isOverdue =
            normalizedStatus !== STATUS.COMPLETED &&
            deadlineDate &&
            deadlineDate < now;

        if (isOverdue) {
            return { text: 'OVERDUE', color: theme.colors.primary, icon: 'alert-circle' };
        }

        const baseColor = STATUS_COLORS[normalizedStatus] || theme.colors.border;

        return {
            text: statusLabel(normalizedStatus).toUpperCase(),
            color: baseColor,
            icon:
                normalizedStatus === STATUS.COMPLETED
                    ? 'checkmark-circle'
                    : normalizedStatus === STATUS.IN_PROGRESS
                        ? 'time-outline'
                        : 'pause-circle-outline',
        };
    };

    const getNextStatus = (currentStatus) => {
        const normalizedStatus = normalizeStatus(currentStatus);
        switch (normalizedStatus) {
            case STATUS.PENDING:
                return STATUS.IN_PROGRESS;
            case STATUS.IN_PROGRESS:
                return STATUS.COMPLETED;
            case STATUS.COMPLETED:
            default:
                return STATUS.PENDING;
        }
    };

    const taskDocId = item.taskId || item.id;

    const statusInfo = getDisplayStatus(item);
    const cardAccentColor = statusInfo.color;
    const nextStatus = getNextStatus(item.status);

    const hasRemarks = item.remarks && item.remarks.length > 0;
    const canEditDeadline = typeof onSetDeadline === 'function';
    const deadlineLabel = formatDate(item.deadline);
    const workLocationMeta =
        WORK_LOCATION_META[String(item.workLocation || 'wfh').toLowerCase()] || WORK_LOCATION_META.wfh;

    const handleDeadlinePress = () => {
        if (canEditDeadline) {
            onSetDeadline(item);
        }
    };

    return (
        <View style={[styles.card, { borderColor: cardAccentColor }]}>
            { }
            <View style={[styles.statusBar, { backgroundColor: cardAccentColor }]} />

            <View style={styles.contentContainer}>
                { }
                <View style={styles.cardHeader}>
                    <Text style={styles.title}>{item.title}</Text>
                    <View style={styles.actions}>

                        { }
                        <TouchableOpacity onPress={() => onEdit(item)} style={styles.iconButton}>
                            <Icon name="create-outline" size={22} color={theme.colors.text} />
                        </TouchableOpacity>

                        { }
                        <TouchableOpacity onPress={() => onDelete(taskDocId)} style={styles.iconButton}>
                            <Icon name="trash-outline" size={22} color={theme.colors.primary} />
                        </TouchableOpacity>
                    </View>
                </View>

                { }
                <Text style={styles.description}>{item.description}</Text>

                <View style={styles.locationRow}>
                    <Icon
                        name={workLocationMeta.icon}
                        size={14}
                        color={theme.colors.text}
                        style={{ marginRight: 6 }}
                    />
                    <Text style={styles.locationText}>
                        Work: {workLocationMeta.label}
                    </Text>
                </View>

                { }
                <View style={styles.cardFooter}>

                    { }
                    <TouchableOpacity
                        onPress={handleDeadlinePress}
                        disabled={!canEditDeadline}
                        style={[styles.deadlineButton, !canEditDeadline && styles.deadlineButtonDisabled]}
                        activeOpacity={0.8}
                    >
                        <Text style={styles.deadline}>
                            <Icon name="calendar-outline" size={14} color={theme.colors.text} /> Due: <Text style={styles.deadlineText}>{deadlineLabel}</Text>
                        </Text>
                        <Icon name="chevron-forward" size={16} color={theme.colors.text} style={{ marginLeft: 5 }} />
                    </TouchableOpacity>

                    { }
                    <TouchableOpacity
                        onPress={() => onStatusChange(taskDocId, nextStatus)}
                        style={[styles.statusBadge, { backgroundColor: statusInfo.color }]}
                        activeOpacity={0.7}
                        accessibilityLabel={`Change status from ${statusInfo.text} to ${statusLabel(nextStatus).toUpperCase()}`}
                    >
                        <Icon name={statusInfo.icon} size={12} color="#FFFFFF" />
                        <Text style={styles.statusText}>{statusInfo.text}</Text>
                    </TouchableOpacity>
                </View>

                { }
                {hasRemarks && (
                    <View style={styles.remarksSection}>
                        <TouchableOpacity
                            onPress={() => setRemarksExpanded(!remarksExpanded)}
                            style={styles.remarksToggle}
                            activeOpacity={0.8}
                        >
                            <Text style={styles.remarksLabel}>
                                Remarks ({item.remarks.length})
                            </Text>
                            <Icon
                                name={remarksExpanded ? "chevron-up-outline" : "chevron-down-outline"}
                                size={18}
                                color={theme.colors.text}
                            />
                        </TouchableOpacity>

                        {remarksExpanded && (
                            <View style={styles.remarksContent}>
                                {item.remarks.map((remark, index) => (
                                    <Text
                                        key={index}
                                        style={styles.remarksText}
                                    >
                                        <Text style={{ fontWeight: 'bold' }}>
                                            {index === 0 ? 'LATEST' : `#${index + 1}`}:
                                        </Text>
                                        {' '}{remark.text}
                                    </Text>
                                ))}
                            </View>
                        )}
                    </View>
                )}
            </View>
        </View>
    );
};

const createStyles = (theme) => StyleSheet.create({
    card: {
        backgroundColor: theme.colors.card,
        borderRadius: 12,
        marginVertical: 8,
        flexDirection: 'row',
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: theme.colors.border,
        elevation: 5,
        shadowColor: theme.dark ? '#000' : '#888',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
    },
    statusBar: {
        width: 6,
        height: '100%',
    },
    contentContainer: {
        flex: 1,
        padding: 16,
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 8,
    },

    title: {
        fontSize: 18,
        fontWeight: '700',
        color: theme.colors.text,
        flex: 1,
        paddingRight: 10,
    },
    actions: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingTop: 4,
    },
    iconButton: {
        marginLeft: 15,
    },
    description: {
        fontSize: 15,
        color: theme.dark ? '#ccc' : '#444',
        marginBottom: 8,
    },
    locationRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 10,
    },
    locationText: {
        fontSize: 13,
        color: theme.colors.text,
        fontWeight: '500',
    },
    cardFooter: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderTopWidth: 1,
        borderTopColor: theme.dark ? '#333' : '#eee',
        paddingTop: 12,
    },
    deadlineButton: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 5,
        paddingRight: 10,
    },
    deadlineButtonDisabled: {
        opacity: 0.6,
    },
    deadline: {
        fontSize: 14,
        color: theme.colors.text,
        fontWeight: '500',
    },
    deadlineText: {
        fontWeight: '700',
        color: theme.colors.text,
    },
    statusBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 4,
        paddingHorizontal: 10,
        borderRadius: 20,
    },
    statusText: {
        fontSize: 12,
        fontWeight: 'bold',
        color: '#FFFFFF',
        marginLeft: 4,
    },
    remarksSection: {
        marginTop: 15,
        paddingTop: 10,
        borderTopWidth: 1,
        borderTopColor: theme.dark ? '#333' : '#eee',
    },
    remarksToggle: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 4,
    },
    remarksLabel: {
        fontSize: 14,
        fontWeight: '600',
        color: theme.colors.text,
    },
    remarksContent: {
        marginTop: 5,
        backgroundColor: theme.dark ? '#333' : '#f5f5f5',
        borderRadius: 8,
        padding: 10,
    },
    remarksText: {
        fontSize: 14,
        color: theme.colors.text,
        lineHeight: 20,
        marginBottom: 5,
    },
});

export default TaskItem;
