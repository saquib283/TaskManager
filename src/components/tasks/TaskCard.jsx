import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { normalizeStatus, statusLabel, STATUS } from '../../utils/statusUtils';

const getThemeStatusColor = (theme, status) => {
  const s = normalizeStatus(status);
  switch (s) {
    case STATUS.PENDING:
      return theme.colors.warning;
    case STATUS.IN_PROGRESS:
      return theme.colors.info;
    case STATUS.COMPLETED:
      return theme.colors.success;
    case STATUS.REJECTED:
      return theme.colors.danger;
    default:
      return theme.colors.border;
  }
};

const safeToDate = (val) => (val?.toDate?.() ? val.toDate() : (val instanceof Date ? val : null));

const WORK_LOCATION_META = {
  wfh: { label: 'Home', icon: 'home-outline' },
  office: { label: 'Office', icon: 'business-outline' },
  field: { label: 'Field', icon: 'navigate-outline' },
};

const TaskCard = ({
  task,
  theme,
  assignerName,
  renderFooter,
  style,
  highlightColor: highlightColorProp,
}) => {
  const deadline = safeToDate(task?.deadline);
  const normalizedStatus = normalizeStatus(task?.status);
  const statusText = statusLabel(normalizedStatus);
  const isCompleted = normalizedStatus === STATUS.COMPLETED;
  const isOverdue = deadline && !isCompleted && deadline < new Date();

  const statusColor = getThemeStatusColor(theme, task?.status);
  const highlightColor = highlightColorProp || (isOverdue ? theme.colors.danger : statusColor);
  const baseTextColor = theme.colors.text || '#1f2937';
  const metaTextColor = baseTextColor.startsWith('#') ? `${baseTextColor}99` : baseTextColor;
  const metaBackground = theme.dark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.06)';
  const statusBackground = highlightColor?.startsWith('#') && highlightColor.length === 7
    ? `${highlightColor}1A`
    : (theme.dark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)');

  const workLocation = WORK_LOCATION_META[(task?.workLocation || 'wfh').toLowerCase()] || WORK_LOCATION_META.wfh;

  const deadlineLabel = deadline
    ? deadline.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'No deadline';

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.card,
          borderColor: theme.colors.border,
          borderLeftColor: highlightColor,
          shadowColor: theme.dark ? '#000' : highlightColor,
        },
        style,
      ]}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.colors.text }]} numberOfLines={2}>
          {task?.title || 'Untitled Task'}
        </Text>

        <View
          style={[
            styles.statusBadge,
            {
              backgroundColor: statusBackground,
              borderColor: highlightColor,
            },
          ]}
        >
          <Ionicons name="ellipse" size={10} color={highlightColor} style={{ marginRight: 6 }} />
          <Text style={[styles.statusBadgeText, { color: highlightColor }]}>{statusText}</Text>
        </View>
      </View>

      {task?.description ? (
        <Text style={[styles.description, { color: metaTextColor }]} numberOfLines={3}>
          {task.description}
        </Text>
      ) : null}

      <View style={styles.metaRow}>
        {assignerName ? (
          <View style={[styles.metaItem, { backgroundColor: metaBackground }]}>
            <Ionicons name="person-outline" size={16} color={metaTextColor} style={styles.metaIcon} />
            <Text style={[styles.metaText, { color: metaTextColor }]} numberOfLines={1}>
              {assignerName}
            </Text>
        </View>
      ) : null}

        {workLocation ? (
          <View style={[styles.metaItem, { backgroundColor: metaBackground }]}>
            <Ionicons
              name={workLocation.icon}
              size={16}
              color={metaTextColor}
              style={styles.metaIcon}
            />
            <Text style={[styles.metaText, { color: metaTextColor }]} numberOfLines={1}>
              {workLocation.label}
            </Text>
          </View>
        ) : null}

        <View style={[styles.metaItem, { backgroundColor: metaBackground }]}>
          <Ionicons
            name={isOverdue ? 'alert-circle-outline' : 'calendar-outline'}
            size={16}
            color={isOverdue ? theme.colors.danger : metaTextColor}
            style={styles.metaIcon}
          />
          <Text
            style={[
              styles.metaText,
              { color: isOverdue ? theme.colors.danger : metaTextColor, fontWeight: isOverdue ? '600' : '500' },
            ]}
            numberOfLines={1}
          >
            {isOverdue ? `Overdue · ${deadlineLabel}` : deadlineLabel}
          </Text>
        </View>
      </View>

      {typeof renderFooter === 'function' ? (
        <View
          style={[
            styles.footer,
            { borderTopColor: theme.dark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)' },
          ]}
        >
          {renderFooter({ statusColor })}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    padding: 18,
    borderWidth: 1,
    borderRadius: 18,
    marginBottom: 18,
    borderLeftWidth: 5,
    elevation: 3,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    flex: 1,
    fontSize: 18,
    fontFamily: 'Poppins',
    fontWeight: '600',
    marginRight: 12,
    letterSpacing: 0.2,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontFamily: 'Poppins',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  description: {
    fontFamily: 'Poppins',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 14,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
    marginBottom: 8,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginHorizontal: 4,
    marginBottom: 8,
  },
  metaIcon: {
    marginRight: 6,
  },
  metaText: {
    fontFamily: 'Poppins',
    fontSize: 12,
    letterSpacing: 0.2,
  },
  footer: {
    marginTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
  },
});

export default TaskCard;
