import React from 'react';
import { Card } from 'react-native-paper';

const ChartCard = ({ title, theme, scale = 1, styles, alignCenter = true, children }) => {
  return (
    <Card style={[styles.chartCard, { backgroundColor: theme.colors.card }]}>
      <Card.Title
        title={title}
        titleStyle={{ color: theme.colors.text, fontSize: 16 * scale }}
      />
      <Card.Content style={alignCenter ? { alignItems: 'center' } : null}>
        {children}
      </Card.Content>
    </Card>
  );
};

export default ChartCard;

