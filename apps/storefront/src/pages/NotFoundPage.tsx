import { Link } from 'react-router-dom';
import { EmptyState } from '../components/ui';

export function NotFoundPage() {
  return (
    <div className="container-page py-12">
      <EmptyState
        title="Page not found"
        description="The page you were looking for does not exist or has moved."
      >
        <div className="flex flex-wrap justify-center gap-3">
          <Link to="/" className="btn-primary">
            Back to home
          </Link>
          <Link to="/products" className="btn-secondary">
            Shop products
          </Link>
        </div>
      </EmptyState>
    </div>
  );
}
