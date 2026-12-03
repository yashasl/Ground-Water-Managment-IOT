import { Link } from 'react-router-dom';
import { ArrowLeft, Droplets } from 'lucide-react';

const NotFound = () => {
  return (
    <div className="notfound-page">
      <span className="brand-mark brand-mark-lg">
        <Droplets size={26} />
      </span>
      <p className="notfound-code">404</p>
      <h1>This page has run dry.</h1>
      <p>The page you requested does not exist or was moved. Head back to your water workspace.</p>
      <Link to="/" className="btn btn-primary">
        <ArrowLeft size={17} />
        Back to dashboard
      </Link>
    </div>
  );
};

export default NotFound;
