import React, { useEffect, useMemo, useState } from 'react';
import { Alert, View, StyleSheet, ScrollView, Pressable } from 'react-native';
import { Button, Modal, Portal, Text, TextInput, useTheme as usePaperTheme } from 'react-native-paper';
import DatePicker from 'react-native-date-picker';

const coerceDate = (value, fallbackDate = null) => {
  if (!value) return fallbackDate;
  if (value instanceof Date) return value;
  if (typeof value.toDate === 'function') return value.toDate();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallbackDate : parsed;
};

const formatDateTime = (date) => {
  if (!date) return 'Select deadline';
  return (
    date.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }) +
    ' at ' +
    date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  );
};

const TaskFormModal = ({
  visible,
  onDismiss,
  onSubmit,
  modalTitle = 'Task Details',
  submitLabel = 'Save Task',
  initialValues = {},
  includeRemarks = false,
  extraContent = null,
  assigneeName,
  disableDeadline = false,
  includeWorkLocationSelection = true,
}) => {
  const theme = usePaperTheme();
  const surfaceColor =
    theme.colors?.elevation?.level2 ??
    theme.colors?.surface ??
    (theme.dark ? '#1F2433' : '#FFFFFF');
  const borderColor =
    theme.colors?.outlineVariant ??
    (theme.dark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.12)');
  const textColor = theme.colors?.onSurface ?? theme.colors?.text ?? '#1F2937';
  const secondaryTextColor =
    theme.colors?.onSurfaceVariant ?? theme.colors?.text + 'AA' ?? 'rgba(148,163,184,0.85)';
  const accentColor = theme.colors?.primary ?? '#5565FF';
  const styles = useMemo(
    () =>
      createStyles({
        surfaceColor,
        borderColor,
        textColor,
        secondaryTextColor,
        accentColor,
        theme,
      }),
    [surfaceColor, borderColor, textColor, secondaryTextColor, accentColor, theme],
  );

  const defaultDeadline = useMemo(() => {
    if (disableDeadline) return null;
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + 1);
    return fallback;
  }, [disableDeadline]);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [deadline, setDeadline] = useState(defaultDeadline);
  const [deadlinePickerOpen, setDeadlinePickerOpen] = useState(false);
  const [remark, setRemark] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [workLocation, setWorkLocation] = useState(initialValues.workLocation || 'wfh');
  const [inputKey, setInputKey] = useState(0);

  const WORK_LOCATION_OPTIONS = useMemo(
    () => [
      { value: 'wfh', label: 'Home' },
      { value: 'office', label: 'Office' },
      { value: 'field', label: 'Field' },
    ],
    []
  );

  useEffect(() => {
    if (visible) {
      setTitle(initialValues.title || '');
      setDescription(initialValues.description || '');
      setDeadline(disableDeadline ? null : coerceDate(initialValues.deadline, defaultDeadline));
      setRemark(initialValues.remark || '');
      setWorkLocation(initialValues.workLocation || 'wfh');
    } else {
      setTitle('');
      setDescription('');
      setRemark('');
      setDeadline(defaultDeadline);
      setSubmitting(false);
      setDeadlinePickerOpen(false);
      setWorkLocation('wfh');
      setInputKey(prev => prev + 1);
    }
  }, [visible, initialValues, defaultDeadline, disableDeadline]);

  const handleSubmit = async () => {
    const trimmedTitle = title.trim();
    const trimmedDescription = description.trim();
    const trimmedRemark = remark.trim();

    if (!trimmedTitle || !trimmedDescription) {
      Alert.alert('Missing information', 'Please provide both a title and description for the task.');
      return;
    }

    if (!disableDeadline) {
      if (!deadline) {
        Alert.alert('Missing deadline', 'Please choose a deadline for this task.');
        return;
      }
      if (deadline.getTime() <= Date.now()) {
        Alert.alert('Invalid deadline', 'Deadline must be set to a future date and time.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const result = await onSubmit({
        title: trimmedTitle,
        description: trimmedDescription,
        deadline: disableDeadline ? null : deadline,
        remark: includeRemarks ? trimmedRemark : undefined,
        workLocation: includeWorkLocationSelection ? workLocation : (initialValues.workLocation || 'wfh'),
      });
      setSubmitting(false);
      if (result !== false) {
        onDismiss?.();
      }
    } catch (error) {
      setSubmitting(false);
    }
  };

  const inputTheme = useMemo(
    () => ({
      roundness: 12,
      colors: {
        primary: accentColor,
        onSurface: textColor,
        background: surfaceColor,
        surface: surfaceColor,
      },
    }),
    [accentColor, surfaceColor, textColor]
  );

  const inputStyle = styles.input;
  const buttonLabelStyle = styles.buttonLabel;

  return (
    <Portal>
      <Modal visible={visible} onDismiss={onDismiss} contentContainerStyle={styles.container}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          <View style={styles.headerBlock}>
            <Text style={styles.headerTitle}>{modalTitle}</Text>
            {assigneeName ? <Text style={styles.headerSubtitle}>{assigneeName}</Text> : null}
          </View>

          <View style={styles.fieldSpacing}>
            <TextInput
              key={`title-${inputKey}`}
              label="Task title"
              defaultValue={title}
              onChangeText={setTitle}
              mode="outlined"
              style={inputStyle}
              theme={inputTheme}
              contentStyle={styles.inputContent}
              activeOutlineColor={accentColor}
              autoCorrect={false}
              spellCheck={false}
            />
          </View>

          <View style={styles.fieldSpacing}>
            <TextInput
              key={`desc-${inputKey}`}
              label="Description"
              defaultValue={description}
              onChangeText={setDescription}
              mode="outlined"
              multiline
              numberOfLines={4}
              style={inputStyle}
              theme={inputTheme}
              contentStyle={[styles.inputContent, styles.largeInputContent]}
              activeOutlineColor={accentColor}
              autoCorrect={false}
              spellCheck={false}
            />
          </View>

          {!disableDeadline && (
            <View style={styles.fieldSpacing}>
              <Button
                mode="contained-tonal"
                icon="calendar-clock"
                onPress={() => setDeadlinePickerOpen(true)}
                style={styles.deadlineButton}
                textColor={textColor}
                contentStyle={styles.deadlineButtonContent}
                labelStyle={styles.deadlineButtonLabel}
              >
                {formatDateTime(deadline)}
              </Button>
              <Text style={styles.sectionHint}>Pick a clear due date to keep progress on track.</Text>
            </View>
          )}

          {includeWorkLocationSelection && (
            <View style={styles.fieldSpacing}>
              <Text style={styles.sectionLabel}>Work Location</Text>
              <View style={styles.workLocationRow}>
                {WORK_LOCATION_OPTIONS.map(option => {
                  const isActive = workLocation === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      onPress={() => setWorkLocation(option.value)}
                      style={[
                        styles.workLocationOption,
                        {
                          borderColor: isActive ? accentColor : borderColor,
                          backgroundColor: isActive ? `${accentColor}1A` : surfaceColor,
                        },
                      ]}
                    >
                      <Text style={[styles.workLocationLabel, { color: "#ffff" }]}>
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.sectionHint}>Let the assignee know where this work should happen.</Text>
            </View>
          )}

          {includeRemarks && (
            <View style={styles.fieldSpacing}>
              <TextInput
                key={`remark-${inputKey}`}
                label="Remark (optional)"
                defaultValue={remark}
                onChangeText={setRemark}
                mode="outlined"
                multiline
                numberOfLines={2}
                style={inputStyle}
                theme={inputTheme}
                contentStyle={[styles.inputContent, styles.mediumInputContent]}
                activeOutlineColor={accentColor}
                autoCorrect={false}
                spellCheck={false}
              />
            </View>
          )}

          {extraContent ? <View style={styles.extraContent}>{extraContent}</View> : null}
        </ScrollView>

        <View style={styles.actionRow}>
          <Button
            mode="outlined"
            onPress={onDismiss}
            textColor={textColor}
            style={[styles.actionButton, styles.cancelButton]}
            contentStyle={styles.actionButtonContent}
            labelStyle={buttonLabelStyle}
            disabled={submitting}
            uppercase={false}
          >
            Cancel
          </Button>
          <Button
            mode="contained"
            onPress={handleSubmit}
            style={[styles.actionButton, styles.confirmButton]}
            buttonColor={accentColor}
            textColor={"#ffff"}
            loading={submitting}
            disabled={submitting}
            contentStyle={styles.actionButtonContent}
            labelStyle={buttonLabelStyle}
            uppercase={false}
          >
            {submitLabel}
          </Button>
        </View>

        {!disableDeadline && (
          <DatePicker
            modal
            mode="datetime"
            open={deadlinePickerOpen}
            date={deadline || defaultDeadline || new Date()}
            onConfirm={(date) => {
              setDeadlinePickerOpen(false);
              setDeadline(date);
            }}
            onCancel={() => setDeadlinePickerOpen(false)}
            minimumDate={new Date()}
            theme={theme.dark ? 'dark' : 'light'}
          />
        )}
      </Modal>
    </Portal>
  );
};

export default TaskFormModal;

const createStyles = ({ surfaceColor, borderColor, textColor, secondaryTextColor, accentColor, theme }) =>
  StyleSheet.create({
    container: {
      backgroundColor: surfaceColor,
      paddingHorizontal: 24,
      paddingVertical: 75,
      marginHorizontal: 20,
      borderRadius: 26,
      width: '100%',
      alignSelf: 'center',
      maxWidth: 520,
      shadowColor: theme.dark ? '#000' : '#101828',
      shadowOpacity: theme.dark ? 0.45 : 0.12,
      shadowRadius: 28,
      shadowOffset: { width: 0, height: 28 },
      elevation: 14,
    },
    scrollContent: {
      paddingBottom: 12,
    },
    headerBlock: {
      marginBottom: 20,
    },
    headerTitle: {
      fontSize: 22,
      fontFamily: 'Poppins',
      fontWeight: '600',
      color: textColor,
      letterSpacing: 0.25,
      marginBottom: 4,
    },
    headerSubtitle: {
      fontSize: 14,
      fontFamily: 'Poppins',
      color: secondaryTextColor,
    },
    fieldSpacing: {
      marginBottom: 18,
    },
    sectionLabel: {
      fontSize: 13,
      fontFamily: 'Poppins',
      fontWeight: '600',
      color: textColor,
      marginBottom: 8,
      letterSpacing: 0.2,
      // textTransform: 'uppercase',
    },
    sectionHint: {
      fontSize: 12,
      fontFamily: 'Poppins',
      color: secondaryTextColor,
      marginTop: 6,
    },
    input: {
      backgroundColor: surfaceColor,
      borderRadius: 14,
    },
    inputContent: {
      fontFamily: 'Poppins',
      fontSize: 14,
    },
    largeInputContent: {
      minHeight: 96,
    },
    mediumInputContent: {
      minHeight: 80,
    },
    deadlineButton: {
      borderRadius: 16,
      borderWidth: 1,
      borderColor: borderColor,
      alignItems: 'center',
      alignSelf: 'stretch',
      width: '100%',
    },
    deadlineButtonContent: {
      paddingVertical: 12,
      paddingHorizontal: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-start',
    },
    deadlineButtonLabel: {
      fontFamily: 'Poppins',
      fontWeight: '600',
      letterSpacing: 0.2,
    },
    extraContent: {
      marginTop: 6,
    },
    workLocationRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    workLocationOption: {
      flex: 1,
      paddingVertical: 12,
      marginHorizontal: 4,
      borderWidth: 1,
      borderRadius: 12,
      alignItems: 'center',
    },
    workLocationLabel: {
      fontFamily: 'Poppins',
      fontWeight: '600',
      letterSpacing: 0.2,
    },
    actionRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    actionButton: {
      flex: 1,
      borderRadius: 16,
      alignSelf: 'stretch',
    },
    actionButtonContent: {
      paddingVertical: 6,
      paddingHorizontal: 6,
    },
    cancelButton: {
      borderColor,
      borderWidth: 1.2,
      marginRight: 6,
      marginLeft: 0,
      backgroundColor: theme.dark ? 'rgba(255,255,255,0.05)' : '#ffffff',
    },
    confirmButton: {
      marginLeft: 6,
      marginRight: 0,
      elevation: 4,
      shadowColor: accentColor,
      shadowOpacity: 0.35,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 8 },
    },
    buttonLabel: {
      fontFamily: 'Poppins',
      fontWeight: '600',
      letterSpacing: 0.3,
    },
  });
