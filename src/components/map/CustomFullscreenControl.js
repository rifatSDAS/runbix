/**
 * CustomFullscreenControl.js
 * Custom fullscreen control for Leaflet maps
 * Works with all map tools and has no external dependencies
 */

class CustomFullscreenControl {
    constructor(map, options = {}) {
        this.map = map;
        this.isFullscreen = false;
        this.options = {
            position: options.position || 'topleft',
            title: options.title || 'Toggle Fullscreen',
            fullscreenTitle: options.fullscreenTitle || 'Exit Fullscreen',
            iconClass: options.iconClass || 'fa-solid fa-expand',
            fullscreenIconClass: options.fullscreenIconClass || 'fa-solid fa-compress'
        };
        
        this.mapContainer = map.getContainer();
        this.originalParent = this.mapContainer.parentElement;
        this.originalStyles = {};
        
        this.init();
    }
    
    init() {
        // Create the control
        const FullscreenControl = L.Control.extend({
            onAdd: (map) => {
                const container = L.DomUtil.create('div', 'leaflet-bar leaflet-control leaflet-control-custom-fullscreen');
                
                this.button = L.DomUtil.create('a', 'leaflet-control-fullscreen-button', container);
                this.button.href = '#';
                this.button.title = this.options.title;
                this.button.setAttribute('role', 'button');
                this.button.setAttribute('aria-label', this.options.title);
                
                // Create icon element
                this.icon = L.DomUtil.create('i', this.options.iconClass, this.button);
                
                // Prevent click from bubbling to map
                L.DomEvent.disableClickPropagation(container);
                L.DomEvent.on(this.button, 'click', this.toggleFullscreen, this);
                
                return container;
            },
            
            onRemove: (map) => {
                L.DomEvent.off(this.button, 'click', this.toggleFullscreen, this);
            }
        });
        
        // Add control to map
        this.control = new FullscreenControl({ position: this.options.position });
        this.control.addTo(this.map);
        
        // Listen for ESC key to exit fullscreen
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.isFullscreen) {
                this.exitFullscreen();
            }
        });
        
        // Listen for browser fullscreen changes
        document.addEventListener('fullscreenchange', () => this.handleFullscreenChange());
        document.addEventListener('webkitfullscreenchange', () => this.handleFullscreenChange());
        document.addEventListener('mozfullscreenchange', () => this.handleFullscreenChange());
        document.addEventListener('MSFullscreenChange', () => this.handleFullscreenChange());
    }
    
    toggleFullscreen(e) {
        e.preventDefault();
        e.stopPropagation();
        
        if (this.isFullscreen) {
            this.exitFullscreen();
        } else {
            this.enterFullscreen();
        }
    }
    
    enterFullscreen() {
        // Save original styles
        this.originalStyles = {
            position: this.mapContainer.style.position,
            width: this.mapContainer.style.width,
            height: this.mapContainer.style.height,
            top: this.mapContainer.style.top,
            left: this.mapContainer.style.left,
            right: this.mapContainer.style.right,
            bottom: this.mapContainer.style.bottom,
            zIndex: this.mapContainer.style.zIndex,
            margin: this.mapContainer.style.margin
        };
        
        // Apply fullscreen styles - CRITICAL: Set all positioning properties
        this.mapContainer.style.position = 'fixed';
        this.mapContainer.style.top = '0';
        this.mapContainer.style.left = '0';
        this.mapContainer.style.right = '0';
        this.mapContainer.style.bottom = '0';
        this.mapContainer.style.width = '100%';
        this.mapContainer.style.height = '100%';
        this.mapContainer.style.zIndex = '9999';
        this.mapContainer.style.margin = '0';
        
        // Add fullscreen class for additional styling
        L.DomUtil.addClass(this.mapContainer, 'leaflet-fullscreen-active');
        
        // Update button appearance
        this.button.title = this.options.fullscreenTitle;
        this.button.setAttribute('aria-label', this.options.fullscreenTitle);
        this.icon.className = this.options.fullscreenIconClass;
        
        this.isFullscreen = true;
        
        // Invalidate map size to recalculate dimensions
        setTimeout(() => {
            this.map.invalidateSize();
        }, 100);
        
        // Fire custom event
        this.map.fire('enterFullscreen');
        
        // Try native fullscreen API as well (optional enhancement)
        this.requestNativeFullscreen();
    }
    
    exitFullscreen() {
        // Restore original styles - restore ALL saved properties
        Object.keys(this.originalStyles).forEach(key => {
            this.mapContainer.style[key] = this.originalStyles[key];
        });
        
        // Remove fullscreen class
        L.DomUtil.removeClass(this.mapContainer, 'leaflet-fullscreen-active');
        
        // Update button appearance
        this.button.title = this.options.title;
        this.button.setAttribute('aria-label', this.options.title);
        this.icon.className = this.options.iconClass;
        
        this.isFullscreen = false;
        
        // Invalidate map size to recalculate dimensions
        setTimeout(() => {
            this.map.invalidateSize();
        }, 100);
        
        // Fire custom event
        this.map.fire('exitFullscreen');
        
        // Exit native fullscreen if active
        this.exitNativeFullscreen();
    }
    
    requestNativeFullscreen() {
        const elem = this.mapContainer;
        
        if (elem.requestFullscreen) {
            elem.requestFullscreen().catch(err => {
                console.log('Native fullscreen not available:', err);
            });
        } else if (elem.webkitRequestFullscreen) {
            elem.webkitRequestFullscreen();
        } else if (elem.mozRequestFullScreen) {
            elem.mozRequestFullScreen();
        } else if (elem.msRequestFullscreen) {
            elem.msRequestFullscreen();
        }
    }
    
    exitNativeFullscreen() {
        if (document.exitFullscreen) {
            document.exitFullscreen().catch(() => {});
        } else if (document.webkitExitFullscreen) {
            document.webkitExitFullscreen();
        } else if (document.mozCancelFullScreen) {
            document.mozCancelFullScreen();
        } else if (document.msExitFullscreen) {
            document.msExitFullscreen();
        }
    }
    
    handleFullscreenChange() {
        // Check if we exited native fullscreen via browser controls
        const isInNativeFullscreen = !!(
            document.fullscreenElement ||
            document.webkitFullscreenElement ||
            document.mozFullScreenElement ||
            document.msFullscreenElement
        );
        
        // If native fullscreen was exited but our fullscreen is active, exit our fullscreen too
        if (!isInNativeFullscreen && this.isFullscreen) {
            this.exitFullscreen();
        }
    }
    
    remove() {
        if (this.isFullscreen) {
            this.exitFullscreen();
        }
        this.control.remove();
    }
}

// ES6 export for webpack/modern bundlers
export { CustomFullscreenControl };

// Also support CommonJS for compatibility
if (typeof module !== 'undefined' && module.exports) {
    module.exports = CustomFullscreenControl;
}