import { render } from 'preact';
import '../shared/ui/styles/base.css';
import { AppErrorBoundary } from '../shared/ui/error-boundary';
import { ServicesProvider } from '../shared/ui/services';
import { OptionsApp } from './options-app';
import './style.css';

const root = document.getElementById('root');
if (root) {
  render(
    <AppErrorBoundary>
      <ServicesProvider>
        <OptionsApp />
      </ServicesProvider>
    </AppErrorBoundary>,
    root,
  );
} else {
  console.error('options.html does not contain a #root element');
}
