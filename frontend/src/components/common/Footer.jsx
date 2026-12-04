import { demoMode } from '../../utils/withMockFallback';

const Footer = () => {
  return (
    <footer className="app-footer">
      <span>Groundwater Management System</span>
      <span>{demoMode ? 'Demo interface · mock data enabled' : 'Water usage · Billing · Device control'}</span>
    </footer>
  );
};

export default Footer;
