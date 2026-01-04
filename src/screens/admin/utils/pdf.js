import { normalizeStatus, STATUS } from '../../../utils/statusUtils';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

const safeDate = (timestamp) => {
  return (timestamp?.toDate?.() || new Date(timestamp || Date.now()));
};

const hoursBetween = (start, end) => (end - start) / 1000 / 3600;
const daysBetween = (start, end) => (end - start) / 1000 / 3600 / 24;

export const generateOverallPdfContent = async (data) => {
  const { tasks, tasksPerUser } = data;
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  let page = pdfDoc.addPage();
  let { width, height } = page.getSize();
  let y = height - 50;
  const margin = 50;
  const lineGap = 16;
  const now = new Date();

  const totalTasks = tasks.length;
  const completedTasksList = tasks.filter(t => normalizeStatus(t.status) === STATUS.COMPLETED);
  const totalCompleted = completedTasksList.length;
  const totalRejected = tasks.filter(t => normalizeStatus(t.status) === STATUS.REJECTED).length;
  const overdueTasks = tasks.filter(t => safeDate(t.deadline) < now && normalizeStatus(t.status) !== STATUS.COMPLETED).length;

  const completionRate = totalTasks > 0 ? (totalCompleted / totalTasks) * 100 : 0;
  const rejectionRate = totalTasks > 0 ? (totalRejected / totalTasks) * 100 : 0;

  const totalCompletionHours = totalCompleted > 0
    ? completedTasksList.reduce((sum, t) => sum + hoursBetween(safeDate(t.createdAt), safeDate(t.updatedAt)), 0)
    : 0;
  const avgCompletionTime = totalCompleted > 0 ? totalCompletionHours / totalCompleted : 0;
  const completedOnTime = completedTasksList.filter(t => safeDate(t.updatedAt) <= safeDate(t.deadline)).length;
  const onTimeRate = totalCompleted > 0 ? (completedOnTime / totalCompleted) * 100 : 0;

  const agingTasks = tasks.filter(t => [STATUS.PENDING, STATUS.IN_PROGRESS].includes(normalizeStatus(t.status)));
  const slowAgingTasks = agingTasks.filter(t => daysBetween(safeDate(t.createdAt), now) >= 3).length;

  const rankedUsers = tasksPerUser
    .filter(u => u.count > 0)
    .map(u => ({ name: u.name, completionRate: (u.completed / u.count) * 100 }))
    .sort((a, b) => b.completionRate - a.completionRate);

  const topPerformer = rankedUsers[0];
  const bottomPerformer = rankedUsers.length > 0 ? rankedUsers[rankedUsers.length - 1] : null;

  page.drawText('TaskManager - Overall Performance Report', { x: margin, y: y, size: 22, font: fontBold, color: rgb(0.18, 0.31, 0.43) });
  y -= 30;
  page.drawText(`Generated: ${new Date().toLocaleDateString()} at ${new Date().toLocaleTimeString()}`, { x: margin, y: y, size: 10, font: font, color: rgb(0.5, 0.5, 0.5) });
  y -= 40;

  page.drawText('Core Operational KPIs', { x: margin, y: y, size: 16, font: fontBold });
  y -= 25;

  const coreKpiData = [
    { label: 'Total Tasks', value: totalTasks, color: rgb(0.2, 0.6, 0.86) },
    { label: 'Completion Rate', value: `${completionRate.toFixed(1)}%`, color: rgb(0.18, 0.8, 0.44) },
    { label: 'Overdue Tasks', value: overdueTasks, color: rgb(0.91, 0.3, 0.24) },
    { label: 'Rejection Rate', value: `${rejectionRate.toFixed(1)}%`, color: rgb(0.5, 0.5, 0.5) },
  ];

  let xOffset = margin;
  const kpiBoxWidth = (width - margin * 2 - 30) / 4;
  const kpiBoxHeight = 55;
  const gap = 10;

  coreKpiData.forEach((kpi, index) => {
    xOffset = margin + (kpiBoxWidth + gap) * index;
    page.drawRectangle({ x: xOffset, y: y - 10, width: kpiBoxWidth, height: 5, color: kpi.color });
    page.drawRectangle({ x: xOffset, y: y - kpiBoxHeight - 5, width: kpiBoxWidth, height: kpiBoxHeight, borderColor: rgb(0.8, 0.8, 0.8), borderWidth: 1, color: rgb(0.98, 0.98, 0.98) });
    page.drawText(String(kpi.value), { x: xOffset + 10, y: y - 30, size: 12, font: fontBold });
    page.drawText(kpi.label, { x: xOffset + 10, y: y - 45, size: 10, font: font });
  });

  y -= 100;
  page = pdfDoc.addPage();
  ({ width, height } = page.getSize());
  y = height - 50;
  page.drawText('Deeper Performance Analysis', { x: margin, y: y, size: 16, font: fontBold });
  y -= 20;

  const col1X = margin;
  const col2X = margin + 280;
  let colY = y;
  page.drawText('Completion Timing:', { x: col1X, y: colY, size: 12, font: fontBold, color: rgb(0.18, 0.31, 0.43) });
  colY -= 14;
  page.drawText(`Avg. Time to Complete:`, { x: col1X, y: colY, size: 10, font: font });
  page.drawText(`${avgCompletionTime.toFixed(1)} hours`, { x: col1X + 130, y: colY, size: 10, font: fontBold });
  colY -= 14;
  page.drawText(`On-Time Rate (Completed):`, { x: col1X, y: colY, size: 10, font: font });
  page.drawText(`${onTimeRate.toFixed(1)}%`, { x: col1X + 130, y: colY, size: 10, font: fontBold, color: onTimeRate > 75 ? rgb(0.18, 0.8, 0.44) : rgb(0.91, 0.3, 0.24) });

  page.drawText('Aging & Productivity:', { x: col2X, y: y, size: 12, font: fontBold, color: rgb(0.18, 0.31, 0.43) });
  let col2Y = y - 14;
  page.drawText(`Slow Aging Tasks (3+ days):`, { x: col2X, y: col2Y, size: 10, font: font });
  page.drawText(String(slowAgingTasks), { x: col2X + 130, y: col2Y, size: 10, font: fontBold, color: slowAgingTasks > 0 ? rgb(0.91, 0.3, 0.24) : rgb(0.18, 0.8, 0.44) });
  col2Y -= 14;
  if (topPerformer) {
    page.drawText(`Top Performer (Comp. Rate):`, { x: col2X, y: col2Y, size: 10, font: font });
    page.drawText(`${topPerformer.name} (${topPerformer.completionRate.toFixed(1)}%)`, { x: col2X + 130, y: col2Y, size: 10, font: fontBold, color: rgb(0.18, 0.8, 0.44) });
    col2Y -= 14;
  }
  if (bottomPerformer) {
    page.drawText(`Needs Review:`, { x: col2X, y: col2Y, size: 10, font: font });
    page.drawText(`${bottomPerformer.name} (${bottomPerformer.completionRate.toFixed(1)}%)`, { x: col2X + 130, y: col2Y, size: 10, font: fontBold, color: rgb(0.91, 0.3, 0.24) });
  }

  page = pdfDoc.addPage();
  y = height - 50;
  page.drawText('Detailed User Performance Breakdown', { x: margin, y: y, size: 16, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
  y -= 20;
  const headers = ['Name', 'Assigned', 'Completed', 'In Prog', 'Overdue', 'On-Time Comp', 'Avg Hrs'];
  const colWidths = [100, 70, 70, 60, 60, 80, 60];
  let x = margin;
  headers.forEach((header, i) => {
    page.drawText(header, { x: x + 5, y: y - 5, size: 9, font: fontBold, color: rgb(0, 0, 0) });
    x += colWidths[i];
  });
  y -= 20;

  tasksPerUser.forEach(user => {
    if (y < 80) { page = pdfDoc.addPage(); y = height - 50; x = margin; headers.forEach((header, i) => { page.drawText(header, { x: x + 5, y: y - 5, size: 9, font: fontBold, color: rgb(0, 0, 0) }); x += colWidths[i]; }); y -= 20; }
    x = margin;
    const avgHours = (user.completed > 0 && user.avgCompletion) ? String(user.avgCompletion.toFixed(2)) : '-';
    page.drawText(user.name.slice(0, 12), { x: x + 5, y: y, size: 9, font }); x += colWidths[0];
    page.drawText(String(user.count), { x: x + 5, y: y, size: 9, font }); x += colWidths[1];
    page.drawText(String(user.completed), { x: x + 5, y: y, size: 9, font }); x += colWidths[2];
    page.drawText(String(user.inProgress), { x: x + 5, y: y, size: 9, font }); x += colWidths[3];
    page.drawText(String(user.overdue), { x: x + 5, y: y, size: 9, font: fontBold, color: user.overdue > 0 ? rgb(0.91, 0.3, 0.24) : rgb(0.1, 0.1, 0.1) }); x += colWidths[4];
    page.drawText(String(user.completedOnTime), { x: x + 5, y: y, size: 9, font }); x += colWidths[5];
    page.drawText(avgHours, { x: x + 5, y: y, size: 9, font });
    y -= 12;
  });

  return pdfDoc.save();
};

export const generateUserPdfContent = async (user) => {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  let page = pdfDoc.addPage();
  let { height } = page.getSize();
  let y = height - 50;
  const margin = 50;
  const lineGap = 16;

  const totalAssigned = user.count || 0;
  const userCompletionRate = totalAssigned > 0 ? (user.completed / totalAssigned) * 100 : 0;
  const userOnTimeRate = user.completed > 0 ? (user.completedOnTime / user.completed) * 100 : 0;
  const userRejectionRate = totalAssigned > 0 ? (user.rejected / totalAssigned) * 100 : 0;

  page.drawText(`Individual Performance Report: ${user.name}`, { x: margin, y: y, size: 24, font: fontBold, color: rgb(0.18, 0.31, 0.43) });
  y -= 24;
  page.drawText('Key Performance Indicators:', { x: margin, y: y, size: 16, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
  y -= 12;

  const dataPairs = [
    ['Total Tasks Assigned:', user.count, rgb(0.18, 0.31, 0.43)],
    ['Completion Rate:', `${userCompletionRate.toFixed(1)}%`, userCompletionRate > 50 ? rgb(0.18, 0.8, 0.44) : rgb(0.95, 0.61, 0.07)],
    ['Rejection Rate:', `${userRejectionRate.toFixed(1)}%`, userRejectionRate > 10 ? rgb(0.91, 0.3, 0.24) : rgb(0.18, 0.8, 0.44)],
    ['Overdue Tasks:', user.overdue, user.overdue > 0 ? rgb(0.91, 0.3, 0.24) : rgb(0.18, 0.8, 0.44)],
    ['On-Time Completion Rate:', `${userOnTimeRate.toFixed(1)}%`, userOnTimeRate > 70 ? rgb(0.18, 0.8, 0.44) : rgb(0.95, 0.61, 0.07)],
    ['Avg. Completion Time (Hrs):', user.avgCompletion?.toFixed ? user.avgCompletion.toFixed(2) : '-', rgb(0.95, 0.61, 0.07)],
  ];

  dataPairs.forEach(([label, value, color]) => {
    page.drawText(label, { x: margin, y: y, size: 12, font: fontBold });
    page.drawText(String(value), { x: margin + 250, y: y, size: 12, font: fontBold, color: color });
    y -= lineGap;
  });

  y -= 40;
  page.drawLine({ start: { x: margin, y: y }, end: { x: margin + 200, y: y }, thickness: 1 });
  page.drawText('Report Administrator Signature', { x: margin, y: y - 15, size: 8, font });

  return pdfDoc.save();
};




